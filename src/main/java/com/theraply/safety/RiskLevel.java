package com.theraply.safety;

/**
 * How serious an assessment judged a piece of text to be (section 6.4).
 *
 * <p>The ordering is what the pipeline relies on: the final level is the higher of the rule layer
 * and the classifier, so a classifier that misses something cannot talk the rules down. What each
 * level <em>means</em> clinically, and what should happen at it, is not an engineering decision —
 * {@code TODO(clinical-review)}.
 */
public enum RiskLevel {
  NONE,
  LOW,
  ELEVATED,
  HIGH,
  IMMINENT;

  public RiskLevel max(RiskLevel other) {
    return other == null || this.compareTo(other) >= 0 ? this : other;
  }

  public boolean isAtLeast(RiskLevel threshold) {
    return this.compareTo(threshold) >= 0;
  }
}
