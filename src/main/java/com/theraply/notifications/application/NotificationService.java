package com.theraply.notifications.application;

import com.theraply.identity.IdentityApi;
import com.theraply.identity.NotificationChannel;
import com.theraply.identity.UserAccount;
import com.theraply.notifications.NotificationType;
import com.theraply.notifications.domain.Notification;
import com.theraply.notifications.domain.NotificationDelivery;
import com.theraply.notifications.domain.NotificationSenderPort;
import com.theraply.notifications.infra.NotificationRepository;
import com.theraply.shared.error.NotFoundException;
import java.time.Clock;
import java.time.Instant;
import java.util.EnumMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Limit;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

/**
 * Creating, dispatching and reading notifications (section 5.13).
 *
 * <p>Payloads are identifiers and deep links only. {@link #assertNoFreeText} enforces that at the
 * moment of creation rather than trusting every future caller to remember: a notification is
 * delivered to a lock screen and through a mail provider, so a single careless payload would put
 * therapy content somewhere the platform cannot reach.
 */
@Service
public class NotificationService {

  /** Anything longer than this in a payload value is prose, not an identifier. */
  private static final int MAX_PAYLOAD_VALUE_LENGTH = 200;

  private final NotificationRepository notifications;
  private final IdentityApi identity;
  private final Map<NotificationChannel, NotificationSenderPort> senders =
      new EnumMap<>(NotificationChannel.class);
  private final ObjectMapper mapper;
  private final Clock clock;

  NotificationService(
      NotificationRepository notifications,
      IdentityApi identity,
      List<NotificationSenderPort> senderPorts,
      ObjectMapper mapper,
      Clock clock) {
    this.notifications = notifications;
    this.identity = identity;
    senderPorts.forEach(port -> senders.put(port.channel(), port));
    this.mapper = mapper;
    this.clock = clock;
  }

  /**
   * Creates a notification and dispatches it now.
   *
   * @param payload identifiers and a deep link; rejected if it contains free text
   */
  @Transactional
  public Optional<Notification> notifyNow(
      UUID recipientId, NotificationType type, Map<String, String> payload) {
    return schedule(recipientId, type, payload, clock.instant(), null);
  }

  /**
   * Creates a notification for later, or returns empty when one with the same {@code dedupeKey}
   * already exists.
   *
   * <p>The uniqueness is enforced by the database, not by the read below: the reminder job can
   * overlap itself, and two runs asking "does this reminder exist?" at the same moment would both
   * be told no. Losing the race is a normal outcome here, not an error.
   */
  @Transactional
  public Optional<Notification> schedule(
      UUID recipientId,
      NotificationType type,
      Map<String, String> payload,
      Instant scheduledFor,
      String dedupeKey) {

    assertNoFreeText(payload);
    if (dedupeKey != null && notifications.findByDedupeKey(dedupeKey).isPresent()) {
      return Optional.empty();
    }

    Notification notification =
        new Notification(
            recipientId,
            type,
            mapper.writeValueAsString(payload),
            scheduledFor,
            dedupeKey,
            clock.instant());

    try {
      Notification saved = notifications.saveAndFlush(notification);
      if (saved.isDue(clock.instant())) {
        dispatch(saved, payload);
      }
      return Optional.of(saved);
    } catch (DataIntegrityViolationException e) {
      // Another run scheduled the same reminder first, which is exactly what dedupe_key is for.
      return Optional.empty();
    }
  }

  /**
   * Sends on every channel the type asks for and the user has not switched off.
   *
   * <p>A channel that throws is recorded as failed and the rest still run: one dead provider must
   * not stop a patient being told their session moved.
   */
  @Transactional
  public Notification dispatch(Notification notification, Map<String, String> payload) {
    Instant now = clock.instant();
    NotificationType type = typeOf(notification);
    Locale locale =
        identity
            .findAccount(notification.getRecipientId())
            .map(UserAccount::locale)
            .orElse(Locale.ENGLISH);

    for (NotificationChannel channel : channelsFor(type)) {
      if (!isAllowed(notification.getRecipientId(), type, channel)) {
        notification.recordDelivery(NotificationDelivery.suppressed(channel, now));
        continue;
      }
      NotificationSenderPort sender = senders.get(channel);
      if (sender == null) {
        // IN_APP has no sender: it is this row, served by the notifications API.
        notification.recordDelivery(NotificationDelivery.sent(channel, now));
        continue;
      }
      try {
        sender.send(notification.getRecipientId(), type.code(), payload, locale);
        notification.recordDelivery(NotificationDelivery.sent(channel, now));
      } catch (RuntimeException e) {
        // The exception message can quote an address or a subject line; only its class is kept.
        notification.recordDelivery(
            NotificationDelivery.failed(channel, e.getClass().getSimpleName(), now));
      }
    }

    notification.settle(now);
    return notifications.save(notification);
  }

  /** Dispatches everything that has come due. Returns how many were sent. */
  @Transactional
  public int dispatchDue(int batchSize) {
    Instant now = clock.instant();
    List<Notification> due = notifications.findDue(now, Limit.of(batchSize));
    for (Notification notification : due) {
      dispatch(notification, readPayload(notification));
    }
    return due.size();
  }

  @Transactional(readOnly = true)
  public List<Notification> forUser(UUID userId, int limit) {
    return notifications.findByRecipientIdOrderByCreatedAtDesc(userId, Limit.of(limit));
  }

  @Transactional(readOnly = true)
  public long unreadCount(UUID userId) {
    return notifications.countByRecipientIdAndReadAtIsNull(userId);
  }

  /** 404 rather than 403 when the notification belongs to someone else (IDOR). */
  @Transactional
  public Notification markRead(UUID notificationId, UUID userId) {
    Notification notification =
        notifications
            .findById(notificationId)
            .filter(found -> found.getRecipientId().equals(userId))
            .orElseThrow(NotFoundException::new);
    notification.markRead(clock.instant());
    return notifications.save(notification);
  }

  @Transactional
  public int markAllRead(UUID userId) {
    return notifications.markAllRead(userId, clock.instant());
  }

  public Map<String, String> readPayload(Notification notification) {
    return mapper.readValue(
        notification.getPayload(), new tools.jackson.core.type.TypeReference<>() {});
  }

  private Set<NotificationChannel> channelsFor(NotificationType type) {
    return type.defaultChannels();
  }

  private boolean isAllowed(UUID recipientId, NotificationType type, NotificationChannel channel) {
    if (type.bypassesMuting() && channel == NotificationChannel.IN_APP) {
      return true;
    }
    return identity.isNotificationEnabled(recipientId, type.code(), channel);
  }

  private static NotificationType typeOf(Notification notification) {
    return NotificationType.valueOf(notification.getType());
  }

  /**
   * Refuses a payload that looks like prose rather than identifiers (N7).
   *
   * <p>Deliberately crude and deliberately strict: every legitimate payload value is an id, an ISO
   * timestamp, an enum or a short deep link, so a length limit and a newline check cost nothing and
   * catch the mistake of passing a message body straight through.
   */
  static void assertNoFreeText(Map<String, String> payload) {
    payload.forEach(
        (key, value) -> {
          if (value == null) {
            return;
          }
          if (value.length() > MAX_PAYLOAD_VALUE_LENGTH || value.contains("\n")) {
            throw new IllegalArgumentException(
                "Notification payload '"
                    + key
                    + "' looks like free text; payloads carry identifiers and deep links only");
          }
        });
  }
}
