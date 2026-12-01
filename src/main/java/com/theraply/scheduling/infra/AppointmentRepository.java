package com.theraply.scheduling.infra;

import com.theraply.scheduling.AppointmentStatus;
import com.theraply.scheduling.domain.Appointment;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AppointmentRepository extends JpaRepository<Appointment, UUID> {

  /**
   * Appointments that occupy a calendar in the window — the ones slot computation must avoid. The
   * status list must stay in step with the {@code appointment_no_double_booking} constraint.
   */
  @Query(
      """
      select a from Appointment a
       where (a.therapistId = :userId or a.patientId = :userId)
         and a.status in (com.theraply.scheduling.AppointmentStatus.REQUESTED,
                          com.theraply.scheduling.AppointmentStatus.CONFIRMED)
         and a.endsAt > :from
         and a.startsAt < :to
       order by a.startsAt
      """)
  List<Appointment> findOccupyingCalendar(
      @Param("userId") UUID userId, @Param("from") Instant from, @Param("to") Instant to);

  @Query(
      """
      select a from Appointment a
       where (a.therapistId = :userId or a.patientId = :userId)
         and a.endsAt > :from
         and a.startsAt < :to
       order by a.startsAt
      """)
  List<Appointment> findInWindow(
      @Param("userId") UUID userId, @Param("from") Instant from, @Param("to") Instant to);

  @Query(
      """
      select a from Appointment a
       where (a.therapistId = :userId or a.patientId = :userId)
       order by a.startsAt desc
      """)
  List<Appointment> findForUser(@Param("userId") UUID userId);

  /** Everyone's appointments starting in the window, for the reminder job. */
  @Query(
      """
      select a from Appointment a
       where a.status in (com.theraply.scheduling.AppointmentStatus.REQUESTED,
                          com.theraply.scheduling.AppointmentStatus.CONFIRMED)
         and a.startsAt >= :from
         and a.startsAt < :to
       order by a.startsAt
      """)
  List<Appointment> findStartingBetween(@Param("from") Instant from, @Param("to") Instant to);

  List<Appointment> findBySeriesIdOrderByStartsAtAsc(UUID seriesId);

  boolean existsByPatientIdAndTherapistIdAndStatus(
      UUID patientId, UUID therapistId, AppointmentStatus status);

  /** Appointments whose time has passed but which are still open, for the completion sweep. */
  @Query(
      """
      select a from Appointment a
       where a.status in (com.theraply.scheduling.AppointmentStatus.REQUESTED,
                          com.theraply.scheduling.AppointmentStatus.CONFIRMED)
         and a.endsAt <= :before
      """)
  List<Appointment> findEndedButOpen(@Param("before") Instant before);
}
