package com.theraply.ai.infra;

import com.theraply.ai.domain.JournalInsight;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface JournalInsightRepository extends JpaRepository<JournalInsight, UUID> {

  Optional<JournalInsight> findByEntryId(UUID entryId);

  List<JournalInsight> findByPatientIdOrderByCreatedAtDesc(UUID patientId);

  List<JournalInsight> findByPatientIdAndCreatedAtBetweenOrderByCreatedAtDesc(
      UUID patientId, Instant from, Instant to);

  void deleteByEntryId(UUID entryId);

  void deleteByPatientId(UUID patientId);
}
