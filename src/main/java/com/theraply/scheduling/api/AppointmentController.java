package com.theraply.scheduling.api;

import com.theraply.scheduling.api.SchedulingDtos.AppointmentResponse;
import com.theraply.scheduling.api.SchedulingDtos.BookRequest;
import com.theraply.scheduling.api.SchedulingDtos.CancelRequest;
import com.theraply.scheduling.api.SchedulingDtos.OutcomeRequest;
import com.theraply.scheduling.api.SchedulingDtos.RescheduleRequest;
import com.theraply.scheduling.api.SchedulingDtos.SeriesRequest;
import com.theraply.scheduling.api.SchedulingDtos.SeriesResponse;
import com.theraply.scheduling.application.BookingService;
import com.theraply.scheduling.application.CalendarService;
import com.theraply.scheduling.application.SeriesService;
import com.theraply.scheduling.domain.Appointment;
import com.theraply.shared.ratelimit.RateLimited;
import com.theraply.shared.security.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Booking and managing appointments (section 5.6).
 *
 * <p>Every operation resolves the appointment against the caller, so there is no id a patient can
 * substitute to reach someone else's session; an appointment that is not theirs is 404, not 403.
 */
@RestController
@RequestMapping("/api/v1/appointments")
@PreAuthorize("hasAnyRole('PATIENT','THERAPIST')")
@Tag(name = "Appointments")
class AppointmentController {

  private final BookingService booking;
  private final SeriesService series;
  private final CalendarService calendar;

  AppointmentController(BookingService booking, SeriesService series, CalendarService calendar) {
    this.booking = booking;
    this.series = series;
    this.calendar = calendar;
  }

  @PostMapping
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("hasRole('PATIENT')")
  @RateLimited(value = "booking", scope = RateLimited.Scope.USER)
  @Operation(
      summary = "Book a session",
      description =
          "409 when the slot has just been taken, with alternative times in the problem detail.")
  AppointmentResponse book(@Valid @RequestBody BookRequest request) {
    return AppointmentResponse.of(
        booking.book(
            CurrentUser.require().id(),
            request.therapistId(),
            request.startsAt(),
            request.format()));
  }

  @GetMapping
  @Operation(summary = "My appointments, most recent first")
  List<AppointmentResponse> mine() {
    return booking.forUser(CurrentUser.require().id()).stream()
        .map(AppointmentResponse::of)
        .toList();
  }

  @GetMapping("/{appointmentId}")
  @Operation(summary = "One appointment")
  AppointmentResponse one(@PathVariable UUID appointmentId) {
    return AppointmentResponse.of(
        booking.requireVisibleTo(appointmentId, CurrentUser.require().id()));
  }

  @PostMapping("/{appointmentId}/confirm")
  @PreAuthorize("hasRole('THERAPIST')")
  @Operation(summary = "Accept a requested session (manual-accept therapists)")
  AppointmentResponse confirm(@PathVariable UUID appointmentId) {
    return AppointmentResponse.of(booking.confirm(appointmentId, CurrentUser.require().id()));
  }

  @PostMapping("/{appointmentId}/cancel")
  @Operation(
      summary = "Cancel",
      description =
          "A patient must cancel before the cancellation window closes; a therapist may always "
              + "cancel, because making them attend when they cannot would be worse.")
  AppointmentResponse cancel(
      @PathVariable UUID appointmentId,
      @Valid @RequestBody(required = false) CancelRequest request) {
    return AppointmentResponse.of(
        booking.cancel(
            appointmentId, CurrentUser.require().id(), request == null ? null : request.reason()));
  }

  @PostMapping("/{appointmentId}/reschedule")
  @Operation(
      summary = "Move to another time",
      description = "Returns the replacement appointment; the original becomes RESCHEDULED.")
  AppointmentResponse reschedule(
      @PathVariable UUID appointmentId, @Valid @RequestBody RescheduleRequest request) {
    return AppointmentResponse.of(
        booking.reschedule(appointmentId, CurrentUser.require().id(), request.startsAt()));
  }

  @PostMapping("/{appointmentId}/outcome")
  @PreAuthorize("hasRole('THERAPIST')")
  @Operation(summary = "Record that the session happened, or that the patient did not attend")
  AppointmentResponse outcome(
      @PathVariable UUID appointmentId, @Valid @RequestBody OutcomeRequest request) {
    return AppointmentResponse.of(
        booking.recordOutcome(appointmentId, CurrentUser.require().id(), request.outcome()));
  }

  @GetMapping(value = "/{appointmentId}/calendar.ics", produces = "text/calendar")
  @Operation(
      summary = "This appointment as a calendar entry",
      description =
          "Carries the time and format only: calendar entries end up in third-party clients, so "
              + "they name nobody.")
  ResponseEntity<String> ics(@PathVariable UUID appointmentId) {
    Appointment appointment = booking.requireVisibleTo(appointmentId, CurrentUser.require().id());
    return ResponseEntity.ok()
        .contentType(MediaType.parseMediaType("text/calendar;charset=UTF-8"))
        .header("Content-Disposition", "attachment; filename=\"session.ics\"")
        .body(calendar.single(appointment));
  }

  // --- recurring series ---

  @PostMapping("/series")
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("hasRole('PATIENT')")
  @RateLimited(value = "booking", scope = RateLimited.Scope.USER)
  @Operation(
      summary = "Book a repeating session",
      description = "Occurrences that clash are skipped and listed in the response.")
  SeriesResponse createSeries(@Valid @RequestBody SeriesRequest request) {
    UUID patientId = CurrentUser.require().id();
    ZoneId zone =
        request.zone() == null || request.zone().isBlank()
            ? ZoneId.of("UTC")
            : ZoneId.of(request.zone());

    SeriesService.SeriesResult result =
        series.create(
            patientId,
            request.therapistId(),
            request.frequency(),
            request.startDate(),
            request.localTime(),
            zone,
            request.format(),
            request.untilDate(),
            request.occurrences());

    return SeriesResponse.of(result.series(), result.booked(), result.skipped());
  }

  @PostMapping("/series/{seriesId}/end")
  @Operation(
      summary = "End a repeating session",
      description = "Cancels future occurrences only; sessions already held are untouched.")
  SeriesResponse endSeries(
      @PathVariable UUID seriesId, @Valid @RequestBody(required = false) CancelRequest request) {
    UUID actorId = CurrentUser.require().id();
    return SeriesResponse.of(
        series.end(seriesId, actorId, request == null ? null : request.reason()),
        List.of(),
        List.of());
  }
}
