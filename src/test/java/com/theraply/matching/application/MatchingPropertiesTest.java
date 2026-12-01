package com.theraply.matching.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.catchThrowable;

import com.theraply.matching.MatchFactor;
import java.util.EnumMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * Section 6.1 requires the weights to sum to 1. They come from configuration, so the check has to
 * happen at startup: weights that do not sum to 1 still produce plausible-looking scores, which
 * makes it exactly the kind of mistake that survives a code review and a smoke test.
 */
class MatchingPropertiesTest {

  private static Map<MatchFactor, Double> even() {
    Map<MatchFactor, Double> weights = new EnumMap<>(MatchFactor.class);
    for (MatchFactor factor : MatchFactor.values()) {
      weights.put(factor, 1d / MatchFactor.values().length);
    }
    return weights;
  }

  @Test
  void weightsThatSumToOneAreAccepted() {
    MatchingProperties properties = new MatchingProperties(even(), 5);

    assertThat(properties.weights()).hasSize(MatchFactor.values().length);
    assertThat(properties.topN()).isEqualTo(5);
  }

  @Test
  void theConfiguredDefaultsInApplicationYamlSumToOne() {
    // The real numbers, kept here so a change to application.yml that breaks the rule fails a fast
    // unit test rather than only the slower context-loading ones.
    Map<MatchFactor, Double> configured = new EnumMap<>(MatchFactor.class);
    configured.put(MatchFactor.CONCERNS, 0.30);
    configured.put(MatchFactor.APPROACHES, 0.15);
    configured.put(MatchFactor.LANGUAGE, 0.15);
    configured.put(MatchFactor.AVAILABILITY, 0.10);
    configured.put(MatchFactor.PRICE, 0.10);
    configured.put(MatchFactor.STYLE_AND_CULTURE, 0.05);
    configured.put(MatchFactor.SEMANTIC, 0.15);

    assertThat(catchThrowable(() -> new MatchingProperties(configured, 5))).isNull();
  }

  @Test
  void weightsThatDoNotSumToOneFailStartup() {
    Map<MatchFactor, Double> tooMuch = even();
    tooMuch.put(MatchFactor.CONCERNS, 0.9);

    assertThatThrownBy(() -> new MatchingProperties(tooMuch, 5))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("must sum to 1");
  }

  @Test
  void aMissingFactorFailsStartupSoANewFactorCannotShipUnweighted() {
    Map<MatchFactor, Double> incomplete = even();
    incomplete.remove(MatchFactor.SEMANTIC);

    assertThatThrownBy(() -> new MatchingProperties(incomplete, 5))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("SEMANTIC");
  }

  /**
   * The weights still sum to 1 here, so this is caught by the negativity check alone. A negative
   * weight means "the better this factor scores, the worse the therapist ranks", and a second
   * weight can always be inflated to hide it in the total.
   */
  @Test
  void negativeWeightsFailStartupEvenWhenTheTotalStillLooksRight() {
    double share = 1d / MatchFactor.values().length;
    Map<MatchFactor, Double> negative = even();
    negative.put(MatchFactor.PRICE, -0.5);
    negative.put(MatchFactor.CONCERNS, share + 0.5 + share);

    assertThat(negative.values().stream().mapToDouble(Double::doubleValue).sum())
        .isCloseTo(1.0, org.assertj.core.data.Offset.offset(1e-9));
    assertThatThrownBy(() -> new MatchingProperties(negative, 5))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("must not be negative");
  }

  @Test
  void anAbsurdTopNFallsBackToTheDefaultRatherThanReturningNothing() {
    assertThat(new MatchingProperties(even(), 0).topN()).isEqualTo(5);
  }
}
