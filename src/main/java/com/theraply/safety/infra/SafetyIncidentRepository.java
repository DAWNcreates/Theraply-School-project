package com.theraply.safety.infra;

import com.theraply.safety.domain.SafetyIncident;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SafetyIncidentRepository extends JpaRepository<SafetyIncident, UUID> {

  /** Urgent first, then oldest first: the order a reviewer should work the queue in. */
  Page<SafetyIncident> findByStatusInOrderByUrgentDescOpenedAtAsc(
      List<SafetyIncident.Status> statuses, Pageable pageable);

  boolean existsByPatientIdAndStatusNot(UUID patientId, SafetyIncident.Status status);
}
