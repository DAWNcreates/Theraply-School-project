package com.theraply.wellbeing.infra;

import com.theraply.wellbeing.domain.CheckIn;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CheckInRepository extends JpaRepository<CheckIn, UUID> {

  List<CheckIn> findByPatientIdOrderByOccurredAtDesc(UUID patientId);

  @Query(
      """
      select c from CheckIn c
       where c.patientId = :patientId
         and c.occurredAt >= :from and c.occurredAt < :to
       order by c.occurredAt
      """)
  List<CheckIn> findInWindow(
      @Param("patientId") UUID patientId, @Param("from") Instant from, @Param("to") Instant to);

  /** The most recent check-ins, for the mood-decline attention rule. */
  @Query(
      """
      select c from CheckIn c
       where c.patientId = :patientId and c.mood is not null
       order by c.occurredAt desc
      """)
  List<CheckIn> findRecentWithMood(
      @Param("patientId") UUID patientId, org.springframework.data.domain.Limit limit);
}
