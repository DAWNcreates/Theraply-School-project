package com.theraply.scheduling;

import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

/** The life of an appointment (section 5.6). */
public enum AppointmentStatus {
  /** Booked, waiting for the therapist to accept (manual-accept therapists only). */
  REQUESTED,
  /** Going ahead. */
  CONFIRMED,
  /** Called off by either party. */
  CANCELLED,
  /** It happened. */
  COMPLETED,
  /** The patient did not attend. */
  NO_SHOW,
  /** Superseded by a new appointment at a different time. */
  RESCHEDULED;

  private static final Map<AppointmentStatus, Set<AppointmentStatus>> ALLOWED =
      Map.of(
          REQUESTED, EnumSet.of(CONFIRMED, CANCELLED, RESCHEDULED),
          CONFIRMED, EnumSet.of(CANCELLED, RESCHEDULED, COMPLETED, NO_SHOW),
          CANCELLED, EnumSet.noneOf(AppointmentStatus.class),
          COMPLETED, EnumSet.noneOf(AppointmentStatus.class),
          NO_SHOW, EnumSet.noneOf(AppointmentStatus.class),
          RESCHEDULED, EnumSet.noneOf(AppointmentStatus.class));

  /** The explicit transition table (architecture rule 4). */
  public boolean canTransitionTo(AppointmentStatus target) {
    return ALLOWED.getOrDefault(this, Set.of()).contains(target);
  }

  /**
   * Whether the appointment still occupies the therapist's calendar. Must stay in step with the
   * {@code where} clause of the {@code appointment_no_double_booking} exclusion constraint.
   */
  public boolean occupiesCalendar() {
    return this == REQUESTED || this == CONFIRMED;
  }

  /** Whether the appointment is still ahead of the parties rather than settled. */
  public boolean isOpen() {
    return occupiesCalendar();
  }
}
