package com.theraply.wellbeing.infra;

import com.theraply.wellbeing.domain.ActivityLog;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ActivityLogRepository extends JpaRepository<ActivityLog, UUID> {

  Optional<ActivityLog> findByActivityIdAndOccurredOn(UUID activityId, LocalDate occurredOn);

  List<ActivityLog> findByActivityIdOrderByOccurredOnDesc(UUID activityId);

  @Query(
      """
      select l from ActivityLog l
       where l.patientId = :patientId
         and l.occurredOn >= :from and l.occurredOn <= :to
       order by l.occurredOn
      """)
  List<ActivityLog> findInWindow(
      @Param("patientId") UUID patientId, @Param("from") LocalDate from, @Param("to") LocalDate to);
}
