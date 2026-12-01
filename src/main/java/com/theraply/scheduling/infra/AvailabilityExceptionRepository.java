package com.theraply.scheduling.infra;

import com.theraply.scheduling.domain.AvailabilityException;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AvailabilityExceptionRepository
    extends JpaRepository<AvailabilityException, UUID> {

  @Query(
      """
      select e from AvailabilityException e
       where e.therapistId = :therapistId
         and e.endsAt > :from
         and e.startsAt < :to
       order by e.startsAt
      """)
  List<AvailabilityException> findOverlapping(
      @Param("therapistId") UUID therapistId, @Param("from") Instant from, @Param("to") Instant to);

  List<AvailabilityException> findByTherapistIdOrderByStartsAtAsc(UUID therapistId);
}
