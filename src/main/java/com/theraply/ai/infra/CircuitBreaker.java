package com.theraply.ai.infra;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Supplier;

/**
 * Stops hammering a provider that is already failing (section 6.0, resilience).
 *
 * <p>Deliberately small: after {@code failureThreshold} consecutive failures the breaker opens for
 * {@code openFor}, and every call during that window fails immediately instead of waiting for a
 * timeout that is not going to come back. The first call after the window is let through and
 * decides whether the breaker closes again.
 *
 * <p>TODO(phase-11): the brief names Resilience4j. This is the same behaviour in the twenty lines
 * the two AI adapters actually need, and swapping it for the library later changes no caller.
 */
final class CircuitBreaker {

  private final String name;
  private final int failureThreshold;
  private final Duration openFor;
  private final Clock clock;

  private final AtomicInteger consecutiveFailures = new AtomicInteger();
  private final AtomicReference<Instant> openedAt = new AtomicReference<>();

  CircuitBreaker(String name, int failureThreshold, Duration openFor, Clock clock) {
    this.name = name;
    this.failureThreshold = failureThreshold;
    this.openFor = openFor;
    this.clock = clock;
  }

  /** Runs the call unless the breaker is open. Exceptions propagate; they also count. */
  <T> T call(Supplier<T> action) {
    Instant opened = openedAt.get();
    if (opened != null) {
      if (clock.instant().isBefore(opened.plus(openFor))) {
        throw new com.theraply.ai.LlmUnavailableException(name + " is unavailable (circuit open)");
      }
      openedAt.set(null);
    }
    try {
      T result = action.get();
      consecutiveFailures.set(0);
      return result;
    } catch (RuntimeException e) {
      if (consecutiveFailures.incrementAndGet() >= failureThreshold) {
        openedAt.set(clock.instant());
        consecutiveFailures.set(0);
      }
      throw e;
    }
  }

  /** True while the breaker is refusing calls; used by the health details. */
  boolean isOpen() {
    Instant opened = openedAt.get();
    return opened != null && clock.instant().isBefore(opened.plus(openFor));
  }
}
