package com.theraply.scheduling;

import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** What other modules may ask the scheduling module. */
public interface SchedulingApi {

  /** An appointment as other modules see it: no cancellation reason, no internal notes. */
  record AppointmentView(
      UUID appointmentId,
      UUID patientId,
      UUID therapistId,
      Instant startsAt,
      Instant endsAt,
      SessionFormat format,
      AppointmentStatus status) {}

  Optional<AppointmentView> find(UUID appointmentId);

  /** Appointments for one party that still occupy the calendar, soonest first. */
  List<AppointmentView> upcomingFor(UUID userId, Instant from, Instant to);

  /**
   * Every appointment starting in the window that still occupies a calendar, for whoever it belongs
   * to. Used by the reminder job, which is not acting for a particular user.
   */
  List<AppointmentView> startingBetween(Instant from, Instant to);

  /** Whether these two have ever had an appointment that completed — reviews depend on it. */
  boolean hasCompletedAppointment(UUID patientId, UUID therapistId);
}
