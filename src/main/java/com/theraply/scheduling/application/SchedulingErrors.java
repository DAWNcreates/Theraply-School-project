package com.theraply.scheduling.application;

import com.theraply.shared.error.ApiException;
import com.theraply.shared.error.BusinessRuleException;
import com.theraply.shared.error.ConflictException;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/** Failures specific to scheduling. */
public final class SchedulingErrors {

  private SchedulingErrors() {}

  /**
   * The therapist is already booked. Carries alternative times so the client can offer them
   * straight away rather than sending the patient back to the calendar (section 5.6).
   */
  public static ApiException slotTaken(List<Instant> alternatives) {
    return new ConflictException(
        "slot-taken",
        Map.of("alternatives", alternatives.stream().map(Instant::toString).toList()));
  }

  /** The patient already has something else at that time. */
  public static ApiException patientBusy() {
    return new ConflictException("patient-busy", Map.of());
  }

  /** The requested time is not one the therapist offers. */
  public static ApiException slotNotOffered() {
    return new BusinessRuleException("slot-not-offered");
  }

  public static ApiException tooLateToBook(long minNoticeMinutes) {
    return new BusinessRuleException(
        "booking-too-late", Map.of("minNoticeMinutes", minNoticeMinutes));
  }

  public static ApiException tooLateToCancel(long windowMinutes) {
    return new BusinessRuleException(
        "cancellation-window-passed", Map.of("windowMinutes", windowMinutes));
  }

  public static ApiException rescheduleLimitReached(int limit) {
    return new BusinessRuleException("reschedule-limit-reached", Map.of("limit", limit));
  }

  /** Booking requires an active care relationship (section 5.6). */
  public static ApiException noCareRelationship() {
    return new BusinessRuleException("no-care-relationship");
  }

  /** The therapist does not offer that format, so there is no duration or price for it. */
  public static ApiException formatNotOffered() {
    return new BusinessRuleException("format-not-offered");
  }

  public static ApiException invalidAppointmentTransition(String status) {
    return new BusinessRuleException("invalid-appointment-transition", Map.of("status", status));
  }

  public static ApiException windowTooWide(int maxDays) {
    return new BusinessRuleException("slot-window-too-wide", Map.of("maxDays", maxDays));
  }
}
