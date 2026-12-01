package com.theraply.wellbeing.infra;

import com.theraply.wellbeing.domain.WorksheetAssignment;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface WorksheetAssignmentRepository extends JpaRepository<WorksheetAssignment, UUID> {

  List<WorksheetAssignment> findByPatientIdOrderByAssignedAtDesc(UUID patientId);

  List<WorksheetAssignment> findByTherapistIdOrderByAssignedAtDesc(UUID therapistId);

  /**
   * Statuses are passed in rather than written as nested-enum literals, which JPQL handles badly.
   */
  @Query(
      """
      select a from WorksheetAssignment a
       where a.patientId = :patientId
         and a.status in :statuses
         and a.dueAt is not null and a.dueAt < :now
      """)
  List<WorksheetAssignment> findOverdueFor(
      @Param("patientId") UUID patientId,
      @Param("statuses") List<WorksheetAssignment.Status> statuses,
      @Param("now") Instant now);
}
