package com.theraply.notifications;

import static org.assertj.core.api.Assertions.assertThat;

import com.theraply.AbstractIntegrationTest;
import com.theraply.identity.NotificationChannel;
import com.theraply.notifications.application.NotificationService;
import com.theraply.notifications.domain.Notification;
import com.theraply.notifications.domain.NotificationDelivery;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Dispatch, preference filtering and reminder idempotency (section 5.13).
 *
 * <p>Driven through the service rather than the API because what matters here is what happens to a
 * notification after it is created, which no endpoint exposes.
 */
class NotificationDeliveryTest extends AbstractIntegrationTest {

  @Autowired NotificationService notifications;

  private static Map<String, String> payload() {
    Map<String, String> payload = new LinkedHashMap<>();
    payload.put("appointmentId", UUID.randomUUID().toString());
    payload.put("deepLink", "/appointments/x");
    return payload;
  }

  @Test
  void aNotificationIsDispatchedAndRecordsWhatEachChannelDid() {
    UUID recipient = UUID.randomUUID();

    Notification created =
        notifications
            .notifyNow(recipient, NotificationType.APPOINTMENT_CHANGED, payload())
            .orElseThrow();

    assertThat(created.getStatus()).isEqualTo(NotificationStatus.SENT);
    assertThat(created.getSentAt()).isNotNull();
    assertThat(created.getDeliveries().stream().map(NotificationDelivery::getChannel))
        .containsExactlyInAnyOrderElementsOf(
            NotificationType.APPOINTMENT_CHANGED.defaultChannels());
  }

  /**
   * Section 5.13: reminder scheduling is idempotent. Two attempts with the same dedupe key must
   * produce one notification, whether they are two runs of the job or two instances racing.
   */
  @Test
  void aReminderWithTheSameDedupeKeyIsOnlyCreatedOnce() {
    UUID recipient = UUID.randomUUID();
    String key = "SESSION_REMINDER:" + UUID.randomUUID() + ":" + recipient + ":1440";

    var first =
        notifications.schedule(
            recipient, NotificationType.SESSION_REMINDER, payload(), java.time.Instant.now(), key);
    var second =
        notifications.schedule(
            recipient, NotificationType.SESSION_REMINDER, payload(), java.time.Instant.now(), key);

    assertThat(first).isPresent();
    assertThat(second).as("the second attempt must not create a duplicate").isEmpty();
  }

  @Test
  void aNotificationScheduledForLaterStaysPendingUntilItIsDue() {
    UUID recipient = UUID.randomUUID();

    Notification later =
        notifications
            .schedule(
                recipient,
                NotificationType.SESSION_REMINDER,
                payload(),
                java.time.Instant.now().plusSeconds(3600),
                null)
            .orElseThrow();

    assertThat(later.getStatus()).isEqualTo(NotificationStatus.PENDING);
    assertThat(later.getSentAt()).isNull();
  }

  /** IN_APP is always delivered; the default channel set is what the type declares. */
  @Test
  void inAppIsAlwaysAmongTheDeliveriesBecauseItCannotBeMuted() {
    UUID recipient = UUID.randomUUID();

    Notification created =
        notifications.notifyNow(recipient, NotificationType.NEW_MESSAGE, payload()).orElseThrow();

    assertThat(
            created.getDeliveries().stream()
                .filter(delivery -> delivery.getChannel() == NotificationChannel.IN_APP)
                .findFirst()
                .orElseThrow()
                .isSent())
        .isTrue();
  }

  @Test
  void readingMarksItReadAndTheUnreadCountFollows() {
    UUID recipient = UUID.randomUUID();
    notifications.notifyNow(recipient, NotificationType.NEW_MESSAGE, payload());
    notifications.notifyNow(recipient, NotificationType.NEW_MESSAGE, payload());

    assertThat(notifications.unreadCount(recipient)).isEqualTo(2);

    Notification first = notifications.forUser(recipient, 10).getFirst();
    notifications.markRead(first.getId(), recipient);
    assertThat(notifications.unreadCount(recipient)).isEqualTo(1);

    assertThat(notifications.markAllRead(recipient)).isEqualTo(1);
    assertThat(notifications.unreadCount(recipient)).isZero();
  }

  /** IDOR: another user's notification is not found rather than forbidden. */
  @Test
  void anotherUsersNotificationCannotBeRead() {
    UUID owner = UUID.randomUUID();
    Notification theirs =
        notifications.notifyNow(owner, NotificationType.NEW_MESSAGE, payload()).orElseThrow();

    org.assertj.core.api.Assertions.assertThatThrownBy(
            () -> notifications.markRead(theirs.getId(), UUID.randomUUID()))
        .isInstanceOf(com.theraply.shared.error.NotFoundException.class);
  }

  /** N7 at the boundary: the guard runs on creation, so a bad payload never reaches the table. */
  @Test
  void aPayloadCarryingProseIsRejectedBeforeItIsStored() {
    Map<String, String> prose = new LinkedHashMap<>();
    prose.put("preview", "a".repeat(500));

    org.assertj.core.api.Assertions.assertThatThrownBy(
            () -> notifications.notifyNow(UUID.randomUUID(), NotificationType.NEW_MESSAGE, prose))
        .isInstanceOf(IllegalArgumentException.class);
  }
}
