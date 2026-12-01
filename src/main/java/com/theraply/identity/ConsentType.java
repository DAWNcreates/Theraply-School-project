package com.theraply.identity;

/**
 * Versioned consents (N4). Each gates the processing it names; withdrawing one stops that
 * processing and purges derived data through {@link ConsentWithdrawn}.
 */
public enum ConsentType {
  /** Terms of service. Required before an account becomes ACTIVE. */
  TERMS(true),
  /** Privacy notice and data processing. Required before an account becomes ACTIVE. */
  PRIVACY(true),
  /**
   * Optional: AI features (personal RAG, smart journal). Withdrawal purges vectors and insights.
   */
  AI_PROCESSING(false),
  /** Optional: a therapist may read shared patient data within the care relationship's scopes. */
  THERAPIST_DATA_ACCESS(false),
  /** Optional: journal entries may be shared per entry. */
  JOURNAL_SHARING(false);

  private final boolean requiredForActivation;

  ConsentType(boolean requiredForActivation) {
    this.requiredForActivation = requiredForActivation;
  }

  public boolean isRequiredForActivation() {
    return requiredForActivation;
  }

  /**
   * A required consent cannot be withdrawn while the account exists; erasure is the way out (N12).
   */
  public boolean isWithdrawable() {
    return !requiredForActivation;
  }
}
