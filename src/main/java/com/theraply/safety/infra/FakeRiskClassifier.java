package com.theraply.safety.infra;

import com.theraply.safety.RiskClassifier;
import com.theraply.safety.RiskLevel;
import com.theraply.shared.config.NonProductionComponent;
import java.util.List;
import java.util.Locale;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * A deterministic stand-in for the LLM classifier, so tests and the demo run offline (section 6.0).
 * Active unless a real adapter is selected with {@code theraply.integrations.risk-classifier}.
 *
 * <p>It reacts only to synthetic markers, which lets tests exercise the parts that matter — the
 * higher of two layers wins, a classifier failure fails closed — without anything resembling real
 * clinical judgment. It is not a classifier and must never be mistaken for one.
 */
@Component
@ConditionalOnProperty(
    name = "theraply.integrations.risk-classifier",
    havingValue = "fake",
    matchIfMissing = true)
class FakeRiskClassifier implements RiskClassifier, NonProductionComponent {

  /** Seen only by this fake: raises the level where the rule layer found nothing. */
  static final String NUANCE_MARKER = "synthetic-nuance-high";

  /** Makes this fake throw, to exercise fail-closed behaviour. */
  static final String FAILURE_MARKER = "synthetic-classifier-failure";

  @Override
  public Classification classify(String text, String language) {
    String lower = text == null ? "" : text.toLowerCase(Locale.ROOT);
    if (lower.contains(FAILURE_MARKER)) {
      throw new IllegalStateException("Simulated classifier failure");
    }
    if (lower.contains(NUANCE_MARKER)) {
      return new Classification(RiskLevel.HIGH, List.of("PLACEHOLDER"), 0.9);
    }
    return new Classification(RiskLevel.NONE, List.of(), 0.5);
  }

  @Override
  public String version() {
    return "fake-classifier-0";
  }

  @Override
  public String describe() {
    return "FakeRiskClassifier (reacts to synthetic markers only; not a real classifier)";
  }
}
