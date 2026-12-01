package com.theraply.wellbeing.infra;

import com.theraply.wellbeing.domain.WorksheetSubmission;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WorksheetSubmissionRepository extends JpaRepository<WorksheetSubmission, UUID> {

  /** Everything one patient submitted, for export and erasure (N12). */
  java.util.List<WorksheetSubmission> findByPatientId(UUID patientId);
}
