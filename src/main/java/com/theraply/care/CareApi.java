package com.theraply.care;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/** What other modules may ask the care module beyond the access question. */
public interface CareApi {

  /**
   * A care relationship as other modules see it. Carries no reason text: why a patient left a
   * therapist is private to the patient (section 5.5).
   */
  record Relationship(
      UUID relationshipId,
      UUID patientId,
      UUID therapistId,
      RelationshipStatus status,
      Set<SharingScope> grantedScopes,
      Instant startedAt,
      Instant endedAt) {}

  /** The patient's current therapist, if any. */
  Optional<Relationship> activeRelationshipOf(UUID patientId);

  /** Every patient this therapist is currently treating. */
  List<Relationship> activePatientsOf(UUID therapistId);

  /** How many patients the therapist is currently treating, for the capacity hard filter (§6.1). */
  int activePatientCount(UUID therapistId);

  /** The scopes a client should pre-select when starting a relationship. */
  Set<SharingScope> defaultScopes();

  /**
   * Ends the patient's current relationship, if any, and starts one with {@code newTherapistId} —
   * in a single transaction, so the patient is never left between therapists.
   *
   * <p>Exposed here because the change-request flow in {@code matching} drives it (section 5.5);
   * the rules still live in the care module.
   */
  Relationship switchTherapist(
      UUID patientId, UUID newTherapistId, Set<SharingScope> scopes, String reasonCode);
}
