package com.theraply.sessions.infra;

import com.theraply.sessions.domain.TherapySession;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface SessionRepository extends JpaRepository<TherapySession, UUID> {

  Optional<TherapySession> findByAppointmentId(UUID appointmentId);

  @Query(
      """
      select s from TherapySession s
       where (s.patientId = :userId or s.therapistId = :userId)
       order by s.scheduledStart desc
      """)
  List<TherapySession> findForUser(@Param("userId") UUID userId);

  /** Sessions nobody finished that should have started by now, for the no-show sweep. */
  @Query(
      """
      select s from TherapySession s
       where s.status in (com.theraply.sessions.SessionStatus.SCHEDULED,
                          com.theraply.sessions.SessionStatus.WAITING,
                          com.theraply.sessions.SessionStatus.IN_PROGRESS)
         and s.scheduledStart <= :before
      """)
  List<TherapySession> findOpenStartedBefore(@Param("before") Instant before);
}
