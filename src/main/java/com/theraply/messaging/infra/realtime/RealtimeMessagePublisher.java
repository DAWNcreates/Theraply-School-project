package com.theraply.messaging.infra.realtime;

import com.theraply.messaging.MessageSent;
import com.theraply.messaging.MessageType;
import java.time.Instant;
import java.util.UUID;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * Pushes a nudge to whoever is subscribed to a conversation's topic (section 5.7).
 *
 * <p>The frame carries identifiers only, never the message body. A WebSocket frame is the least
 * controlled delivery path in the system — it reaches every open tab, including one left on a
 * shared screen — and a client that wants the text can fetch it over the authenticated REST
 * endpoint, which re-checks authorization at that moment (N7).
 *
 * <p>Uses {@code @TransactionalEventListener} rather than {@code @ApplicationModuleListener}: this
 * is the same module and needs to fire promptly after commit, without the persistent event log that
 * cross-module listeners use.
 */
@Component
class RealtimeMessagePublisher {

  /** What subscribers receive: enough to react, nothing to leak. */
  record MessageNotice(
      UUID messageId, UUID conversationId, UUID senderId, MessageType type, Instant sentAt) {}

  private final SimpMessagingTemplate broker;

  RealtimeMessagePublisher(SimpMessagingTemplate broker) {
    this.broker = broker;
  }

  @TransactionalEventListener
  void onMessageSent(MessageSent event) {
    broker.convertAndSend(
        MessagingWebSocketConfig.CONVERSATION_TOPIC + event.conversationId(),
        new MessageNotice(
            event.messageId(),
            event.conversationId(),
            event.senderId(),
            event.type(),
            event.sentAt()));
  }
}
