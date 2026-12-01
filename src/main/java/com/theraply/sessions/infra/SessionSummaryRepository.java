package com.theraply.sessions.infra;

import com.theraply.sessions.domain.SessionSummary;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SessionSummaryRepository extends JpaRepository<SessionSummary, UUID> {

  List<SessionSummary> findByPatientIdOrderByCreatedAtDesc(UUID patientId);
}
