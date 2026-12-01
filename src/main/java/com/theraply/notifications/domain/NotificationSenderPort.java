package com.theraply.notifications.domain;

import com.theraply.identity.NotificationChannel;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Delivers a notification on one channel (section 5.13). One port per channel, selected by the
 * channel it declares, so adding SMS later does not touch the dispatch logic.
 *
 * <p>Implementations receive a template id and identifiers, not rendered prose about a patient, and
 * must not log the arguments.
 */
public interface NotificationSenderPort {

  /** Which channel this adapter serves. */
  NotificationChannel channel();

  /**
   * Sends it.
   *
   * @param arguments identifiers and a deep link; never message, journal or note text
   * @throws RuntimeException when delivery fails; the caller records a failure code, not this
   *     exception's message
   */
  void send(UUID recipientId, String templateId, Map<String, String> arguments, Locale locale);
}
