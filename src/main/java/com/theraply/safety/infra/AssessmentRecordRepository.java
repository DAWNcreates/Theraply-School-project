package com.theraply.safety.infra;

import com.theraply.safety.domain.AssessmentRecord;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AssessmentRecordRepository extends JpaRepository<AssessmentRecord, UUID> {}
