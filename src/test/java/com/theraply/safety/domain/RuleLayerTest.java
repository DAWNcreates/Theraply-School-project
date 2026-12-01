package com.theraply.safety.domain;

import static org.assertj.core.api.Assertions.assertThat;

import com.theraply.safety.RiskLevel;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * The rule layer as a mechanism (section 6.4). These tests use synthetic markers on purpose: what
 * is under test is matching, not clinical judgment, and the brief requires test fixtures to be
 * neutral and non-graphic.
 */
class RuleLayerTest {

  private final RuleLayer rules =
      new RuleLayer(
          "test",
          Map.of(
              "en",
              List.of(
                  new RuleLayer.Entry("marker-low", RiskLevel.LOW, "A"),
                  new RuleLayer.Entry("marker-high", RiskLevel.HIGH, "B")),
              "fr",
              List.of(new RuleLayer.Entry("marqueur-élevé", RiskLevel.ELEVATED, "C"))));

  @Test
  void ordinaryTextIsNone() {
    assertThat(rules.evaluate("A quiet week, mostly work.", "en").level())
        .isEqualTo(RiskLevel.NONE);
  }

  @Test
  void theHighestMatchingEntryWinsAndEveryCategoryIsReported() {
    RuleLayer.Result result = rules.evaluate("marker-low and then marker-high", "en");

    assertThat(result.level()).isEqualTo(RiskLevel.HIGH);
    assertThat(result.categories()).containsExactlyInAnyOrder("A", "B");
  }

  @Test
  void matchingIgnoresCaseAndAccents() {
    assertThat(rules.evaluate("MARKER-HIGH", "en").level()).isEqualTo(RiskLevel.HIGH);
    assertThat(rules.evaluate("un marqueur-eleve ici", "fr").level()).isEqualTo(RiskLevel.ELEVATED);
  }

  @Test
  void anEntryDoesNotFireInsideALongerWord() {
    assertThat(rules.evaluate("premarker-highway", "en").level()).isEqualTo(RiskLevel.NONE);
  }

  /** An unlisted language is checked against everything rather than assessed as silent. */
  @Test
  void anUnknownLanguageFallsBackToEveryLexicon() {
    assertThat(rules.evaluate("marker-high", "de").level()).isEqualTo(RiskLevel.HIGH);
    assertThat(rules.evaluate("marqueur-élevé", null).level()).isEqualTo(RiskLevel.ELEVATED);
  }

  @Test
  void blankTextIsNone() {
    assertThat(rules.evaluate("   ", "en").level()).isEqualTo(RiskLevel.NONE);
    assertThat(rules.evaluate(null, "en").level()).isEqualTo(RiskLevel.NONE);
  }

  @Test
  void levelsCombineByTakingTheHigher() {
    assertThat(RiskLevel.LOW.max(RiskLevel.HIGH)).isEqualTo(RiskLevel.HIGH);
    assertThat(RiskLevel.IMMINENT.max(RiskLevel.NONE)).isEqualTo(RiskLevel.IMMINENT);
    assertThat(RiskLevel.ELEVATED.max(null)).isEqualTo(RiskLevel.ELEVATED);
  }
}
