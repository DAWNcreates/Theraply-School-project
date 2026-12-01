package com.theraply.support;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;

/** A clock tests can move, so expiry, cooldowns and lockouts are exercised without sleeping. */
public class MutableClock extends Clock {

  private volatile Instant instant;
  private final ZoneId zone;

  public MutableClock(Instant instant) {
    this(instant, ZoneId.of("UTC"));
  }

  private MutableClock(Instant instant, ZoneId zone) {
    this.instant = instant;
    this.zone = zone;
  }

  public void advance(Duration amount) {
    instant = instant.plus(amount);
  }

  public void setTo(Instant newInstant) {
    instant = newInstant;
  }

  @Override
  public ZoneId getZone() {
    return zone;
  }

  @Override
  public Clock withZone(ZoneId newZone) {
    return new MutableClock(instant, newZone);
  }

  @Override
  public Instant instant() {
    return instant;
  }
}
