package com.theraply.safety;

import java.util.List;

/**
 * The second layer of assessment: a classifier for nuance the rule layer cannot see (section 6.4).
 *
 * <p>Declared here and implemented by the AI module (Phase 10) through {@code LlmPort} — declaring
 * it on this side keeps the dependency pointing from {@code ai} to {@code safety}, which the AI
 * guard needs anyway, instead of closing a cycle.
 *
 * <p>Implementations throw on failure or timeout rather than guessing; the caller turns that into
 * fail-closed behaviour.
 */
public interface RiskClassifier {

  /** What the classifier concluded. */
  record Classification(RiskLevel level, List<String> categories, double confidence) {}

  Classification classify(String text, String language);

  /** Identifies the model and prompt version, for the assessment record. Never the prompt. */
  String version();
}
