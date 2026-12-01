package com.theraply.shared.ratelimit;

import java.time.Duration;
import java.util.Map;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * @param buckets bucket name to its limit; a name with no entry is not limited
 * @param maxKeys upper bound on tracked callers, so the limiter cannot be used to exhaust memory
 */
@ConfigurationProperties("theraply.rate-limit")
public record RateLimitProperties(Map<String, Limit> buckets, int maxKeys) {

  /**
   * @param capacity requests allowed per window
   * @param window length of the window
   */
  public record Limit(long capacity, Duration window) {}

  public RateLimitProperties {
    buckets = buckets == null ? Map.of() : Map.copyOf(buckets);
    maxKeys = maxKeys <= 0 ? 100_000 : maxKeys;
  }
}
