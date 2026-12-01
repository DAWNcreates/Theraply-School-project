package com.theraply.therapists.infra;

import com.theraply.therapists.domain.TherapistReview;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface TherapistReviewRepository extends JpaRepository<TherapistReview, UUID> {

  Optional<TherapistReview> findByPatientIdAndTherapistId(UUID patientId, UUID therapistId);

  /** Derived rather than JPQL: a nested enum literal in a query string is needlessly brittle. */
  List<TherapistReview> findByTherapistIdAndStatusOrderByCreatedAtDesc(
      UUID therapistId, TherapistReview.Status status);

  List<TherapistReview> findByTherapistId(UUID therapistId);

  List<TherapistReview> findByPatientIdOrderByCreatedAtDesc(UUID patientId);
}
