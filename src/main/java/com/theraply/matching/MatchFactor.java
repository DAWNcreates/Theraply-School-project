package com.theraply.matching;

/**
 * The things matching scores a therapist on (section 6.1 step 3). Public because the per-factor
 * breakdown is part of the API contract: a recommendation a patient cannot interrogate is not
 * explainable.
 *
 * <p>A factor that cannot be computed for a given patient — no budget given, no free-text goals,
 * embeddings not configured — is left out of that run rather than scored zero, and the remaining
 * weights are renormalised. Scoring an unanswerable question as zero would quietly punish every
 * therapist equally and make the totals lie about what was actually compared.
 */
public enum MatchFactor {
  /** How much of what the patient is dealing with the therapist specialises in. */
  CONCERNS,
  /** Overlap between preferred therapeutic approaches and the ones the therapist practises. */
  APPROACHES,
  /** Whether they share a language. A MUST strength makes this a hard filter as well. */
  LANGUAGE,
  /** How soon the therapist has an opening. Not computable until scheduling exists (Phase 4). */
  AVAILABILITY,
  /** How the cheapest session compares with the patient's stated budget. */
  PRICE,
  /**
   * Cultural and linguistic fit, from the patient's special-category answers. Only ever applied
   * when the patient opted in to storing them (N5).
   */
  STYLE_AND_CULTURE,
  /**
   * Similarity between the patient's free-text goals and the therapist's own description, via the
   * embedding port. Consent-gated (N11) and skipped when no adapter is configured.
   */
  SEMANTIC
}
