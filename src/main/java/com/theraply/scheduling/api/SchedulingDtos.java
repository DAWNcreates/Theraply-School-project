package com.theraply.scheduling.api;

import com.theraply.scheduling.AppointmentStatus;
import com.theraply.scheduling.domain.Appointment;
import com.theraply.scheduling.domain.AppointmentSeries;
import com.theraply.scheduling.domain.AvailabilityException;
import com.theraply.scheduling.domain.AvailabilityRule;
import com.theraply.scheduling.domain.BookingPolicy;
import com.theraply.scheduling.domain.SlotCalculator;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/** Request and response bodies for scheduling. */
final class SchedulingDtos {

  private SchedulingDtos() {}

  // --- availability ---

  @Schema(description = "One weekly window, written in the therapist's own local time.")
  record RuleDto(
      @NotNull DayOfWeek dayOfWeek,
      @NotNull LocalTime startLocalTime,
      @NotNull LocalTime endLocalTime,
      @Min(5) @Max(480) int slotMinutes,
      @Min(0) @Max(240) int bufferMinutes,
      @NotEmpty Set<SessionFormat> formats,
      LocalDate validFrom,
      LocalDate validTo) {

    static RuleDto of(AvailabilityRule rule) {
      return new RuleDto(
          rule.getDayOfWeek(),
          rule.getStartLocalTime(),
          rule.getEndLocalTime(),
          rule.getSlotMinutes(),
          rule.getBufferMinutes(),
          rule.getFormats(),
          rule.getValidFrom(),
          rule.getValidTo());
    }
  }

  @Schema(description = "Replaces the whole weekly pattern.")
  record UpdateAvailabilityRequest(@Valid @NotNull List<@Valid RuleDto> rules) {}

  @Schema(description = "Time blocked out, or offered outside the weekly pattern.")
  record ExceptionRequest(
      @NotNull Instant startsAt,
      @NotNull Instant endsAt,
      @NotNull AvailabilityException.Kind kind,
      @Size(max = 500) String note) {}

  @Schema(
      description =
          "An exception as the therapist sees it. The note is theirs alone and is never served to "
              + "patients.")
  record ExceptionResponse(
      UUID id, Instant startsAt, Instant endsAt, AvailabilityException.Kind kind, String note) {

    static ExceptionResponse of(AvailabilityException exception) {
      return new ExceptionResponse(
          exception.getId(),
          exception.getStartsAt(),
          exception.getEndsAt(),
          exception.getKind(),
          exception.getNote());
    }
  }

  @Schema(description = "How this therapist wants bookings handled.")
  record BookingPolicyRequest(
      boolean autoConfirm,
      @Min(0) @Max(20160) Integer minNoticeMinutes,
      @Min(0) @Max(20160) Integer cancellationWindowMinutes,
      @Min(0) @Max(20) Integer maxReschedules) {}

  record BookingPolicyResponse(
      boolean autoConfirm,
      Integer minNoticeMinutes,
      Integer cancellationWindowMinutes,
      Integer maxReschedules) {

    static BookingPolicyResponse of(BookingPolicy policy) {
      return new BookingPolicyResponse(
          policy.isAutoConfirm(),
          policy.getMinNoticeMinutes(),
          policy.getCancellationWindowMinutes(),
          policy.getMaxReschedules());
    }
  }

  @Schema(description = "A bookable opening, always in UTC.")
  record SlotResponse(Instant startsAt, Instant endsAt) {

    static SlotResponse of(SlotCalculator.Slot slot) {
      return new SlotResponse(slot.startsAt(), slot.endsAt());
    }
  }

  // --- appointments ---

  @Schema(description = "Book a session at a time the slots endpoint offered.")
  record BookRequest(
      @NotNull UUID therapistId, @NotNull Instant startsAt, @NotNull SessionFormat format) {}

  record RescheduleRequest(@NotNull Instant startsAt) {}

  record CancelRequest(@Size(max = 500) String reason) {}

  @Schema(description = "Record what happened after the session time passed. Therapists only.")
  record OutcomeRequest(@NotNull AppointmentStatus outcome) {}

  @Schema(description = "An appointment as either party sees it.")
  record AppointmentResponse(
      UUID appointmentId,
      UUID patientId,
      UUID therapistId,
      Instant startsAt,
      Instant endsAt,
      String patientZone,
      SessionFormat format,
      AppointmentStatus status,
      UUID seriesId,
      long priceMinor,
      String currency,
      int rescheduleCount) {

    static AppointmentResponse of(Appointment appointment) {
      return new AppointmentResponse(
          appointment.getId(),
          appointment.getPatientId(),
          appointment.getTherapistId(),
          appointment.getStartsAt(),
          appointment.getEndsAt(),
          appointment.getPatientZone().getId(),
          appointment.getFormat(),
          appointment.getStatus(),
          appointment.getSeriesId(),
          appointment.price().amountMinor(),
          appointment.price().currencyCode(),
          appointment.getRescheduleCount());
    }
  }

  // --- series ---

  @Schema(
      description =
          "A repeating appointment. Give either an end date or a number of occurrences. The time "
              + "is local to the zone given, so it survives a daylight-saving change.")
  record SeriesRequest(
      @NotNull UUID therapistId,
      @NotNull AppointmentSeries.Frequency frequency,
      @NotNull LocalDate startDate,
      @NotNull LocalTime localTime,
      @Size(max = 64) String zone,
      @NotNull SessionFormat format,
      LocalDate untilDate,
      @Min(1) @Max(104) Integer occurrences) {}

  @Schema(
      description =
          "What the series actually produced. Occurrences that clashed are reported rather than "
              + "failing the whole request.")
  record SeriesResponse(
      UUID seriesId,
      AppointmentSeries.Frequency frequency,
      LocalDate startDate,
      LocalDate untilDate,
      Integer occurrences,
      AppointmentSeries.Status status,
      List<AppointmentResponse> booked,
      List<Instant> skipped) {

    static SeriesResponse of(
        AppointmentSeries series, List<Appointment> booked, List<Instant> skipped) {
      return new SeriesResponse(
          series.getId(),
          series.getFrequency(),
          series.getStartDate(),
          series.getUntilDate(),
          series.getOccurrences(),
          series.getStatus(),
          booked.stream().map(AppointmentResponse::of).toList(),
          skipped);
    }
  }

  @Schema(
      description = "A freshly issued calendar subscription URL. Shown once and not recoverable.")
  record CalendarFeedResponse(String feedUrl) {}
}
