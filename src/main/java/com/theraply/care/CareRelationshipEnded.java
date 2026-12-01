package com.theraply.care;

import java.time.Instant;
import java.util.UUID;

/**
 * Published when a care relationship ends, whoever ended it.
 *
 * <p>Access is already revoked by the time this is delivered: the relationship row is ENDED in the
 * committed transaction, and {@link CareAccessPolicy} reads that row. Listeners handle the
 * consequences (closing conversations, cancelling future appointments), never the revocation
 * itself, because Modulith delivers these asynchronously.
 *
 * <p>The patient's own data stays with the patient. What the therapist authored stays with the
 * therapist — see {@code docs/OPEN_QUESTIONS.md}, {@code TODO(legal-review)}.
 *
 * @param reasonCode a stable code, never the patient's own words
 */
public record CareRelationshipEnded(
    UUID relationshipId,
    UUID patientId,
    UUID therapistId,
    UUID endedBy,
    String reasonCode,
    Instant endedAt) {}
