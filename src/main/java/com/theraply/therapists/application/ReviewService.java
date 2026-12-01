package com.theraply.therapists.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.shared.error.BusinessRuleException;
import com.theraply.shared.error.NotFoundException;
import com.theraply.therapists.ReviewEligibility;
import com.theraply.therapists.domain.TherapistProfile;
import com.theraply.therapists.domain.TherapistReview;
import com.theraply.therapists.infra.TherapistProfileRepository;
import com.theraply.therapists.infra.TherapistReviewRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Therapist reviews (section 5.3).
 *
 * <p>Only a patient who has actually completed a session may review, checked through the {@link
 * ReviewEligibility} port rather than trusted from the request. One review per patient per
 * therapist, enforced by a unique index and editable afterwards.
 *
 * <p>The aggregate rating on the therapist's profile is recomputed from published reviews only, so
 * hiding a review takes it out of the score as well as out of the list.
 */
@Service
public class ReviewService {

  private final TherapistReviewRepository reviews;
  private final TherapistProfileRepository profiles;
  private final ReviewEligibility eligibility;
  private final AuditService audit;
  private final Clock clock;

  ReviewService(
      TherapistReviewRepository reviews,
      TherapistProfileRepository profiles,
      ReviewEligibility eligibility,
      AuditService audit,
      Clock clock) {
    this.reviews = reviews;
    this.profiles = profiles;
    this.eligibility = eligibility;
    this.audit = audit;
    this.clock = clock;
  }

  /**
   * Writes or updates the patient's review of this therapist.
   *
   * @throws com.theraply.shared.error.ApiException 422 when they have never completed a session
   *     with them
   */
  @Transactional
  public TherapistReview submit(UUID patientId, UUID therapistId, int rating, String comment) {
    if (!eligibility.mayReview(patientId, therapistId)) {
      throw new BusinessRuleException("review-requires-completed-session");
    }
    Instant now = clock.instant();

    TherapistReview review =
        reviews
            .findByPatientIdAndTherapistId(patientId, therapistId)
            .map(
                existing -> {
                  existing.update(rating, comment, now);
                  return existing;
                })
            .orElseGet(() -> new TherapistReview(patientId, therapistId, rating, comment, now));

    TherapistReview saved = reviews.save(review);
    recomputeRating(therapistId, now);

    audit.record(
        new AuditEntry(
            "THERAPIST_REVIEW_SUBMITTED",
            "THERAPIST_REVIEW",
            saved.getId().toString(),
            patientId,
            AuditOutcome.SUCCESS));
    return saved;
  }

  /** What patients see on a therapist's profile: published reviews only. */
  @Transactional(readOnly = true)
  public List<TherapistReview> publishedFor(UUID therapistId) {
    return reviews.findByTherapistIdAndStatusOrderByCreatedAtDesc(
        therapistId, TherapistReview.Status.PUBLISHED);
  }

  @Transactional(readOnly = true)
  public List<TherapistReview> writtenBy(UUID patientId) {
    return reviews.findByPatientIdOrderByCreatedAtDesc(patientId);
  }

  /** Moderation (section 5.16). The reason stays internal. */
  @Transactional
  public TherapistReview hide(UUID reviewId, String reason) {
    TherapistReview review = reviews.findById(reviewId).orElseThrow(NotFoundException::new);
    Instant now = clock.instant();
    review.hide(reason, now);
    reviews.save(review);
    recomputeRating(review.getTherapistId(), now);

    audit.record(
        new AuditEntry(
            "THERAPIST_REVIEW_HIDDEN",
            "THERAPIST_REVIEW",
            reviewId.toString(),
            review.getPatientId(),
            AuditOutcome.SUCCESS));
    return review;
  }

  @Transactional
  public TherapistReview publish(UUID reviewId) {
    TherapistReview review = reviews.findById(reviewId).orElseThrow(NotFoundException::new);
    Instant now = clock.instant();
    review.publish(now);
    reviews.save(review);
    recomputeRating(review.getTherapistId(), now);
    return review;
  }

  /** Recomputed from published reviews only, so hiding one removes it from the score too. */
  private void recomputeRating(UUID therapistId, Instant now) {
    List<TherapistReview> published = publishedFor(therapistId);
    profiles
        .findById(therapistId)
        .ifPresent(
            profile -> {
              BigDecimal average =
                  published.isEmpty()
                      ? null
                      : BigDecimal.valueOf(
                              published.stream()
                                  .mapToInt(TherapistReview::getRating)
                                  .average()
                                  .orElse(0))
                          .setScale(2, RoundingMode.HALF_UP);
              profile.recordReviewStatistics(average, published.size(), now);
              profiles.save(profile);
            });
  }

  @Transactional(readOnly = true)
  public TherapistProfile requireProfile(UUID therapistId) {
    return profiles.findById(therapistId).orElseThrow(NotFoundException::new);
  }
}
