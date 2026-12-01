package com.theraply.therapists;

import com.theraply.shared.money.Money;
import com.theraply.shared.vocabulary.Vocabularies.Approach;
import com.theraply.shared.vocabulary.Vocabularies.Concern;
import com.theraply.shared.vocabulary.Vocabularies.Gender;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/** What other modules may ask, and tell, the therapists module. */
public interface TherapistsApi {

  /**
   * The public facts about a therapist, as matching and discovery need them. Carries no licence
   * number, no internal notes and nothing patient-related.
   */
  record TherapistSummary(
      UUID therapistId,
      String displayName,
      Set<Concern> specializations,
      Set<Approach> approaches,
      Set<String> languages,
      Set<SessionFormat> sessionFormats,
      Gender gender,
      Integer yearsExperience,
      boolean acceptingNewPatients,
      // Null means the therapist set no ceiling; matching then applies no capacity filter.
      Integer maxActivePatients,
      VerificationStatus verificationStatus,
      Long lowestPriceMinor,
      String currency,
      String bio) {}

  /**
   * One thing a therapist offers. Scheduling needs the duration to lay out slots and the price to
   * snapshot onto an appointment at the moment it is booked.
   */
  record OfferedSession(SessionFormat format, int durationMinutes, Money price) {}

  Optional<TherapistSummary> find(UUID therapistId);

  /** What this therapist offers, empty when they have set nothing up. */
  List<OfferedSession> offeredSessions(UUID therapistId);

  List<TherapistSummary> findAllById(List<UUID> therapistIds);

  /** Every therapist matching may consider: verified, accepting patients, account active. */
  List<TherapistSummary> discoverable();

  /** True when this therapist may be shown to patients and take bookings. */
  boolean isAvailableForPatients(UUID therapistId);

  /**
   * Applies a verification decision taken by the admin module.
   *
   * @throws IllegalStateException when the transition is not allowed
   */
  void applyVerificationDecision(UUID therapistId, VerificationStatus status, Instant at);

  /** Licences expiring on or before the given date, for the nightly reminder and expiry job. */
  List<ExpiringLicence> licencesExpiringOnOrBefore(LocalDate date);

  record ExpiringLicence(UUID therapistId, LocalDate expiresAt) {}

  /**
   * Hides a review as the outcome of a moderation case (section 5.16). The reason stays internal.
   *
   * @return the id of the patient who wrote it, so the case can record whose content was acted on
   */
  UUID hideReview(UUID reviewId, String reason);
}
