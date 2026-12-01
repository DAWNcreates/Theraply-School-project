package com.theraply.scheduling.api;

import com.theraply.scheduling.api.SchedulingDtos.BookingPolicyRequest;
import com.theraply.scheduling.api.SchedulingDtos.BookingPolicyResponse;
import com.theraply.scheduling.api.SchedulingDtos.ExceptionRequest;
import com.theraply.scheduling.api.SchedulingDtos.ExceptionResponse;
import com.theraply.scheduling.api.SchedulingDtos.RuleDto;
import com.theraply.scheduling.api.SchedulingDtos.SlotResponse;
import com.theraply.scheduling.api.SchedulingDtos.UpdateAvailabilityRequest;
import com.theraply.scheduling.application.AvailabilityService;
import com.theraply.shared.security.CurrentUser;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * A therapist's availability, and the slots it produces for patients (section 5.6).
 *
 * <p>The two halves are deliberately asymmetric. A therapist edits their own availability and sees
 * their own notes; a patient asking for slots gets times and nothing else — not the rules, not the
 * exceptions, and never the reason a period is blocked.
 */
@RestController
@RequestMapping("/api/v1")
@Tag(name = "Availability")
class AvailabilityController {

  private final AvailabilityService availability;

  AvailabilityController(AvailabilityService availability) {
    this.availability = availability;
  }

  // --- patient-facing ---

  @GetMapping("/therapists/{therapistId}/slots")
  @PreAuthorize("isAuthenticated()")
  @Operation(
      summary = "Bookable openings",
      description =
          "Computed in the therapist's zone and returned as UTC instants. Times inside the "
              + "minimum-notice window, blocked periods and existing bookings are already removed.")
  List<SlotResponse> slots(
      @PathVariable UUID therapistId,
      @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
      @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
      @RequestParam SessionFormat format) {
    return availability.slots(therapistId, from, to, format).stream()
        .map(SlotResponse::of)
        .toList();
  }

  // --- therapist-facing ---

  @GetMapping("/therapists/me/availability")
  @PreAuthorize("hasRole('THERAPIST')")
  @Operation(summary = "My weekly pattern")
  List<RuleDto> myAvailability() {
    return availability.rulesOf(CurrentUser.require().id()).stream().map(RuleDto::of).toList();
  }

  @PutMapping("/therapists/me/availability")
  @PreAuthorize("hasRole('THERAPIST')")
  @Operation(summary = "Replace my weekly pattern")
  List<RuleDto> replaceAvailability(@Valid @RequestBody UpdateAvailabilityRequest request) {
    List<AvailabilityService.RuleInput> inputs =
        request.rules().stream()
            .map(
                rule ->
                    new AvailabilityService.RuleInput(
                        rule.dayOfWeek(),
                        rule.startLocalTime(),
                        rule.endLocalTime(),
                        rule.slotMinutes(),
                        rule.bufferMinutes(),
                        rule.formats(),
                        rule.validFrom(),
                        rule.validTo()))
            .toList();

    return availability.replaceRules(CurrentUser.require().id(), inputs).stream()
        .map(RuleDto::of)
        .toList();
  }

  @GetMapping("/therapists/me/availability/exceptions")
  @PreAuthorize("hasRole('THERAPIST')")
  @Operation(summary = "My blocked and extra periods")
  List<ExceptionResponse> myExceptions() {
    return availability.exceptionsOf(CurrentUser.require().id()).stream()
        .map(ExceptionResponse::of)
        .toList();
  }

  @PostMapping("/therapists/me/availability/exceptions")
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("hasRole('THERAPIST')")
  @Operation(summary = "Block time out, or offer extra time")
  ExceptionResponse addException(@Valid @RequestBody ExceptionRequest request) {
    return ExceptionResponse.of(
        availability.addException(
            CurrentUser.require().id(),
            request.startsAt(),
            request.endsAt(),
            request.kind(),
            request.note()));
  }

  @DeleteMapping("/therapists/me/availability/exceptions/{exceptionId}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @PreAuthorize("hasRole('THERAPIST')")
  @Operation(summary = "Remove one")
  void removeException(@PathVariable UUID exceptionId) {
    availability.removeException(CurrentUser.require().id(), exceptionId);
  }

  @GetMapping("/therapists/me/booking-policy")
  @PreAuthorize("hasRole('THERAPIST')")
  @Operation(summary = "How my bookings are handled")
  BookingPolicyResponse policy() {
    return BookingPolicyResponse.of(availability.policyOf(CurrentUser.require().id()));
  }

  @PutMapping("/therapists/me/booking-policy")
  @PreAuthorize("hasRole('THERAPIST')")
  @Operation(
      summary = "Change how my bookings are handled",
      description = "Null limits fall back to the platform default.")
  BookingPolicyResponse updatePolicy(@Valid @RequestBody BookingPolicyRequest request) {
    return BookingPolicyResponse.of(
        availability.updatePolicy(
            CurrentUser.require().id(),
            request.autoConfirm(),
            request.minNoticeMinutes(),
            request.cancellationWindowMinutes(),
            request.maxReschedules()));
  }
}
