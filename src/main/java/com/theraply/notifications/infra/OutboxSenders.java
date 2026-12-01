package com.theraply.notifications.infra;

import com.theraply.identity.NotificationChannel;
import com.theraply.notifications.domain.NotificationSenderPort;
import com.theraply.shared.config.NonProductionComponent;
import com.theraply.shared.outbox.DevOutbox;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Fake channels that write to the dev outbox instead of contacting a provider, so demo and tests
 * run offline (section 7). Active unless a real adapter is selected with {@code
 * theraply.integrations.notification-sender}.
 *
 * <p>IN_APP has no fake: it is served from the database by the notifications API and pushed over
 * the existing WebSocket, so there is nothing external to stand in for.
 */
@Configuration
@ConditionalOnProperty(
    name = "theraply.integrations.notification-sender",
    havingValue = "fake",
    matchIfMissing = true)
class OutboxSenders {

  /**
   * Records the template id and the identifiers, never rendered prose — the outbox is read in
   * development and demos, and must not become the one place patient content is visible (N7).
   */
  private record OutboxSender(NotificationChannel channel, DevOutbox outbox)
      implements NotificationSenderPort, NonProductionComponent {

    @Override
    public void send(
        UUID recipientId, String templateId, Map<String, String> arguments, Locale locale) {
      outbox.record(channel.name(), recipientId.toString(), templateId, arguments.toString());
    }

    @Override
    public String describe() {
      return "Outbox" + channel.name() + "Sender (writes to the dev outbox, nothing is sent)";
    }
  }

  @Bean
  NotificationSenderPort outboxEmailSender(DevOutbox outbox) {
    return new OutboxSender(NotificationChannel.EMAIL, outbox);
  }

  @Bean
  NotificationSenderPort outboxSmsSender(DevOutbox outbox) {
    return new OutboxSender(NotificationChannel.SMS, outbox);
  }

  @Bean
  NotificationSenderPort outboxPushSender(DevOutbox outbox) {
    return new OutboxSender(NotificationChannel.PUSH, outbox);
  }
}
