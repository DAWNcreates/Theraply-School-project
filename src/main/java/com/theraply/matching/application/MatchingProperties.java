package com.theraply.matching.application;

import com.theraply.matching.MatchFactor;
import java.util.EnumMap;
import java.util.Map;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * The weights matching runs with (section 6.1 step 3).
 *
 * <p>They are configuration rather than constants because tuning them is a product decision, and
 * they are validated at startup because a set that does not sum to 1 produces scores that cannot be
 * compared between runs — a silent failure that would be hard to notice from the outside.
 *
 * @param weights weight per factor, over all factors, summing to 1
 * @param topN how many recommendations a run returns
 */
@ConfigurationProperties("theraply.matching")
public record MatchingProperties(Map<MatchFactor, Double> weights, int topN) {

  /** Tolerance for the sum, since these are decimals written by hand in YAML. */
  private static final double EPSILON = 1e-6;

  public MatchingProperties {
    weights = weights == null ? Map.of() : new EnumMap<>(weights);
    topN = topN <= 0 ? 5 : topN;

    if (weights.size() != MatchFactor.values().length) {
      throw new IllegalStateException(
          "theraply.matching.weights must give a weight to every factor; missing "
              + missing(weights));
    }
    // Checked before the sum: a negative weight is the more specific fault, and two of them can
    // cancel out into a total that looks perfectly valid.
    if (weights.values().stream().anyMatch(weight -> weight == null || weight < 0)) {
      throw new IllegalStateException("theraply.matching.weights must not be negative");
    }
    double sum = weights.values().stream().mapToDouble(Double::doubleValue).sum();
    if (Math.abs(sum - 1d) > EPSILON) {
      throw new IllegalStateException("theraply.matching.weights must sum to 1, but sum to " + sum);
    }
  }

  private static String missing(Map<MatchFactor, Double> weights) {
    return java.util.Arrays.stream(MatchFactor.values())
        .filter(factor -> !weights.containsKey(factor))
        .map(Enum::name)
        .toList()
        .toString();
  }
}
