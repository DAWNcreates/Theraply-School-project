package com.theraply.messaging.infra;

import com.theraply.messaging.MessagingApi;
import com.theraply.messaging.domain.Conversation;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Serves the messaging module's public API: counts and timestamps, never content. */
@Service
class MessagingApiAdapter implements MessagingApi {

  private final ConversationRepository conversations;
  private final MessageRepository messages;

  MessagingApiAdapter(ConversationRepository conversations, MessageRepository messages) {
    this.conversations = conversations;
    this.messages = messages;
  }

  @Override
  @Transactional(readOnly = true)
  public long unreadCountFor(UUID userId) {
    return conversations.findForUser(userId).stream()
        .mapToLong(conversation -> messages.countUnreadFor(conversation.getId(), userId))
        .sum();
  }

  @Override
  @Transactional(readOnly = true)
  public Optional<MessageContent> messageContent(UUID messageId) {
    return messages
        .findById(messageId)
        .filter(message -> message.getBody() != null)
        .flatMap(
            message ->
                conversations
                    .findById(message.getConversationId())
                    .map(
                        conversation ->
                            new MessageContent(
                                message.getId(),
                                conversation.getPatientId(),
                                message.getSenderId(),
                                message.getBody())));
  }

  @Override
  @Transactional(readOnly = true)
  public boolean isParticipant(UUID messageId, UUID userId) {
    return messages
        .findById(messageId)
        .flatMap(message -> conversations.findById(message.getConversationId()))
        .map(conversation -> conversation.involves(userId))
        .orElse(false);
  }

  @Override
  @Transactional(readOnly = true)
  public Optional<Instant> lastMessageAt(UUID patientId, UUID therapistId) {
    return conversations.findBetween(patientId, therapistId).map(Conversation::getLastMessageAt);
  }
}
