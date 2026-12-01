package com.theraply.scheduling.application;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Platform-wide scheduling policy. Each value is the fallback for therapists who set no preference
 * of their own (section 5.6).
 *
 * @param minNotice how far ahead a session must be booked
 * @param cancellationWindow how late a session may still be cancelled without penalty
 * @param maxReschedules how many times one appointment may move
 * @param bookingHorizon how far into the future slots and series occurrences are offered
 * @param maxSlotDays the widest window one slot query may ask for
 */
@ConfigurationProperties("theraply.scheduling")
public record SchedulingProperties(
    Duration minNotice,
    Duration cancellationWindow,
    int maxReschedules,
    Duration bookingHorizon,
    int maxSlotDays) {

  public SchedulingProperties {
    minNotice = minNotice == null ? Duration.ofHours(12) : minNotice;
    cancellationWindow = cancellationWindow == null ? Duration.ofHours(24) : cancellationWindow;
    maxReschedules = maxReschedules <= 0 ? 3 : maxReschedules;
    bookingHorizon = bookingHorizon == null ? Duration.ofDays(120) : bookingHorizon;
    maxSlotDays = maxSlotDays <= 0 ? 62 : maxSlotDays;
  }
}
