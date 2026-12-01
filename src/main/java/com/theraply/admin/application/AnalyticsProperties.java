package com.theraply.admin.application;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * How platform analytics behave (N9).
 *
 * @param suppressionThreshold the k in k-anonymity: any count below this is withheld rather than
 *     shown, because a count of one or two is a statement about identifiable people
 * @param retentionWeeks how many weekly cohorts the retention view goes back
 */
@ConfigurationProperties(prefix = "theraply.analytics")
public record AnalyticsProperties(int suppressionThreshold, int retentionWeeks) {

  public AnalyticsProperties {
    suppressionThreshold = suppressionThreshold <= 0 ? 5 : suppressionThreshold;
    retentionWeeks = retentionWeeks <= 0 ? 12 : retentionWeeks;
  }

  /**
   * The value as a reader may see it, or empty when the cohort is too small.
   *
   * <p>Zero is returned as zero: "nobody did this" identifies no one. It is the small non-zero
   * counts that leak.
   */
  public Integer visible(int count) {
    if (count == 0 || count >= suppressionThreshold) {
      return count;
    }
    return null;
  }
}
