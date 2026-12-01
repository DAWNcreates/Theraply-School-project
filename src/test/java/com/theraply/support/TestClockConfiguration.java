package com.theraply.support;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/**
 * Replaces the application clock with one the test controls. {@code ClockConfig} backs off because
 * it declares {@code @ConditionalOnMissingBean}.
 */
@TestConfiguration(proxyBeanMethods = false)
public class TestClockConfiguration {

  /**
   * Where tests start, then move from. Anchored to real time on purpose: the JWT decoder validates
   * {@code exp} against the system clock, so a token minted at a hard-coded past date would always
   * look expired. Truncated to the second so a run stays reproducible.
   */
  public static final Instant START = Instant.now().truncatedTo(ChronoUnit.SECONDS);

  /**
   * A {@link MutableClock} is a {@link Clock}, so this single bean satisfies both injection points
   * and {@code ClockConfig} backs off.
   */
  @Bean
  @Primary
  public MutableClock clock() {
    return new MutableClock(START);
  }
}
