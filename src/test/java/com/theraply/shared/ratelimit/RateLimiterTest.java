package com.theraply.shared.ratelimit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.util.Map;
import org.junit.jupiter.api.Test;

class RateLimiterTest {

  private static RateLimiter limiter(long capacity, Duration window) {
    return new RateLimiter(
        new RateLimitProperties(
            Map.of("auth", new RateLimitProperties.Limit(capacity, window)), 0));
  }

  @Test
  void allowsUpToTheCapacityThenRefuses() {
    RateLimiter limiter = limiter(3, Duration.ofMinutes(5));

    for (int i = 0; i < 3; i++) {
      assertThatCode(() -> limiter.check("auth", "1.2.3.4")).doesNotThrowAnyException();
    }

    assertThatThrownBy(() -> limiter.check("auth", "1.2.3.4"))
        .isInstanceOf(RateLimitExceededException.class)
        .extracting(e -> ((RateLimitExceededException) e).retryAfterSeconds())
        .satisfies(seconds -> assertThat(seconds).isPositive());
  }

  @Test
  void callersAreCountedSeparately() {
    RateLimiter limiter = limiter(1, Duration.ofMinutes(5));
    limiter.check("auth", "1.2.3.4");

    assertThatCode(() -> limiter.check("auth", "5.6.7.8")).doesNotThrowAnyException();
    assertThatThrownBy(() -> limiter.check("auth", "1.2.3.4"))
        .isInstanceOf(RateLimitExceededException.class);
  }

  @Test
  void bucketsAreIndependentOfEachOther() {
    RateLimiter limiter =
        new RateLimiter(
            new RateLimitProperties(
                Map.of(
                    "auth", new RateLimitProperties.Limit(1, Duration.ofMinutes(5)),
                    "otp", new RateLimitProperties.Limit(1, Duration.ofMinutes(5))),
                0));
    limiter.check("auth", "1.2.3.4");

    assertThatCode(() -> limiter.check("otp", "1.2.3.4")).doesNotThrowAnyException();
  }

  @Test
  void anUnconfiguredBucketIsNotLimited() {
    RateLimiter limiter = limiter(1, Duration.ofMinutes(5));

    for (int i = 0; i < 50; i++) {
      assertThatCode(() -> limiter.check("no-such-bucket", "1.2.3.4")).doesNotThrowAnyException();
    }
  }

  @Test
  void theKeyMapIsBoundedSoDistinctCallersCannotExhaustMemory() {
    RateLimiter limiter =
        new RateLimiter(
            new RateLimitProperties(
                Map.of("auth", new RateLimitProperties.Limit(1, Duration.ofMinutes(5))), 10));

    // Far more distinct keys than the bound; the limiter must keep working.
    for (int i = 0; i < 100; i++) {
      limiter.check("auth", "10.0.0." + i);
    }

    assertThatCode(() -> limiter.check("auth", "10.0.0.200")).doesNotThrowAnyException();
  }

  @Test
  void tokensRefillOverTime() throws InterruptedException {
    RateLimiter limiter = limiter(1, Duration.ofMillis(200));
    limiter.check("auth", "1.2.3.4");
    assertThatThrownBy(() -> limiter.check("auth", "1.2.3.4"))
        .isInstanceOf(RateLimitExceededException.class);

    Thread.sleep(250);

    assertThatCode(() -> limiter.check("auth", "1.2.3.4")).doesNotThrowAnyException();
  }

  @Test
  void resetForgetsEveryCaller() {
    RateLimiter limiter = limiter(1, Duration.ofMinutes(5));
    limiter.check("auth", "1.2.3.4");

    limiter.reset();

    assertThatCode(() -> limiter.check("auth", "1.2.3.4")).doesNotThrowAnyException();
  }

  @Test
  void propertiesDefaultSafely() {
    RateLimitProperties properties = new RateLimitProperties(null, -5);

    assertThat(properties.buckets()).isEmpty();
    assertThat(properties.maxKeys()).isPositive();
  }
}
