package com.theraply.billing;

/**
 * Something a plan can grant (section 5.14).
 *
 * <p>The business model is undecided, so these are the units a plan is assembled from rather than a
 * fixed set of tiers. Pay-per-session, a student plan, a premium AI tier and an organisation plan
 * are all expressible by choosing different subsets, with no code change.
 *
 * <p>The codes are stable strings because they are stored on plan rows: renaming a constant would
 * silently strip a feature from every plan that grants it.
 */
public enum Feature {
  /** Exchanging messages with a therapist. */
  MESSAGING("MESSAGING"),
  /** Booking and attending live sessions. */
  SESSIONS("SESSIONS"),
  /** The AI assistant and personal RAG (Phase 10). */
  AI_ASSISTANT("AI_ASSISTANT"),
  /** The smart journal (Phase 10). */
  AI_JOURNAL("AI_JOURNAL"),
  /** Content items marked as requiring a paid plan. */
  PREMIUM_CONTENT("PREMIUM_CONTENT"),
  /** Self-management: journal, check-ins, goals, worksheets. */
  SELF_CARE("SELF_CARE");

  private final String code;

  Feature(String code) {
    this.code = code;
  }

  public String code() {
    return code;
  }

  /** Null-safe lookup, so an unknown code on an old plan row does not blow up a read. */
  public static java.util.Optional<Feature> fromCode(String code) {
    for (Feature feature : values()) {
      if (feature.code.equals(code)) {
        return java.util.Optional.of(feature);
      }
    }
    return java.util.Optional.empty();
  }
}
