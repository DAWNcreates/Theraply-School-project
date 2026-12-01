package com.theraply.sessions.application;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Timing rules for live sessions (section 5.8).
 *
 * @param joinWindow how long before the scheduled start the room opens — people arrive early
 * @param gracePeriod how long after the start nobody joining counts as a no-show, and how long
 *     after the scheduled end a session that overran may still be joined
 */
@ConfigurationProperties("theraply.sessions")
public record SessionProperties(Duration joinWindow, Duration gracePeriod) {

  public SessionProperties {
    joinWindow = joinWindow == null ? Duration.ofMinutes(15) : joinWindow;
    gracePeriod = gracePeriod == null ? Duration.ofMinutes(15) : gracePeriod;
  }

  /** Alias kept short at the call site. */
  public Duration graceperiod() {
    return gracePeriod;
  }
}
