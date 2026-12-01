package com.theraply;

import com.theraply.shared.config.NonProductionComponent;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.concurrent.atomic.AtomicReference;

/**
 * The application clock in the demo (BRIEF §7): real time plus an advance that an operator can
 * increase, so reminders, no-shows and licence expiries can be shown without waiting for them.
 *
 * <p>Time only moves forward. Going back would let a demo produce audit events older than the ones
 * before them and appointments that end before they were booked. Copies made with {@link #withZone}
 * share the advance, so every service sees the same moment.
 *
 * <p>A {@link NonProductionComponent}: production refuses to start if this bean exists.
 */
class DemoClock extends Clock implements NonProductionComponent {

  /** The largest single step: enough to reach any licence expiry or yearly job. */
  static final Duration MAX_ADVANCE = Duration.ofDays(366);

  private final Clock base;
  private final AtomicReference<Duration> offset;

  DemoClock(Clock base) {
    this(base, new AtomicReference<>(Duration.ZERO));
  }

  private DemoClock(Clock base, AtomicReference<Duration> offset) {
    this.base = base;
    this.offset = offset;
  }

  /** Whether a step is allowed: strictly positive and no larger than {@link #MAX_ADVANCE}. */
  static boolean isValidAdvance(Duration by) {
    return by != null && by.isPositive() && by.compareTo(MAX_ADVANCE) <= 0;
  }

  void advance(Duration by) {
    if (!isValidAdvance(by)) {
      throw new IllegalArgumentException("An advance must be positive and at most 366 days");
    }
    offset.accumulateAndGet(by, Duration::plus);
  }

  void reset() {
    offset.set(Duration.ZERO);
  }

  Duration offset() {
    return offset.get();
  }

  @Override
  public Instant instant() {
    return base.instant().plus(offset.get());
  }

  @Override
  public ZoneId getZone() {
    return base.getZone();
  }

  @Override
  public Clock withZone(ZoneId zone) {
    return new DemoClock(base.withZone(zone), offset);
  }

  @Override
  public String describe() {
    return "DemoClock (movable application clock)";
  }
}
