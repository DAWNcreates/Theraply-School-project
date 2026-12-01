package com.theraply.shared.ratelimit;

import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import io.github.bucket4j.ConsumptionProbe;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Component;

/**
 * In-memory token buckets (N8). One instance holds the state, which is enough for a single
 * deployable; a distributed backend would be needed only if we ever run several instances.
 *
 * <p>The key map is bounded: once {@code maxKeys} is reached it is cleared rather than grown, so a
 * flood of distinct keys cannot exhaust memory. That briefly forgives existing callers, which is
 * preferable to falling over.
 */
@Component
public class RateLimiter {

  private final RateLimitProperties properties;
  private final Map<String, Bucket> buckets = new ConcurrentHashMap<>();

  public RateLimiter(RateLimitProperties properties) {
    this.properties = properties;
  }

  /**
   * Consumes one token.
   *
   * @throws RateLimitExceededException when the bucket is empty
   */
  public void check(String bucketName, String key) {
    RateLimitProperties.Limit limit = properties.buckets().get(bucketName);
    if (limit == null) {
      return;
    }
    if (buckets.size() >= properties.maxKeys()) {
      buckets.clear();
    }
    Bucket bucket = buckets.computeIfAbsent(bucketName + '|' + key, ignored -> newBucket(limit));

    ConsumptionProbe probe = bucket.tryConsumeAndReturnRemaining(1);
    if (!probe.isConsumed()) {
      long seconds = Duration.ofNanos(probe.getNanosToWaitForRefill()).toSeconds() + 1;
      throw new RateLimitExceededException(seconds);
    }
  }

  /** Forgets all state. Test support only. */
  public void reset() {
    buckets.clear();
  }

  private static Bucket newBucket(RateLimitProperties.Limit limit) {
    return Bucket.builder()
        .addLimit(
            Bandwidth.builder()
                .capacity(limit.capacity())
                .refillGreedy(limit.capacity(), limit.window())
                .build())
        .build();
  }
}
