package com.theraply.messaging.application;

import com.theraply.care.CareRelationshipEnded;
import com.theraply.care.CareRelationshipStarted;
import com.theraply.messaging.domain.Conversation;
import com.theraply.messaging.infra.ConversationRepository;
import com.theraply.messaging.infra.MessageRepository;
import com.theraply.shared.error.NotFoundException;
import java.time.Clock;
import java.util.List;
import java.util.UUID;
import org.springframework.modulith.events.ApplicationModuleListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Conversations, one per care relationship (section 5.7).
 *
 * <p>They are created and closed by care events rather than by anyone calling an endpoint, so a
 * conversation cannot exist without a relationship behind it and cannot outlive one. Closing only
 * stops new messages; whether the therapist may still <em>read</em> the history is {@code
 * CareAccessPolicy}'s decision, and a patient always keeps their own.
 */
@Service
public class ConversationService {

  private final ConversationRepository conversations;
  private final MessageRepository messages;
  private final Clock clock;

  ConversationService(
      ConversationRepository conversations, MessageRepository messages, Clock clock) {
    this.conversations = conversations;
    this.messages = messages;
    this.clock = clock;
  }

  /** Idempotent: a repeated event must not create a second thread for one relationship. */
  @ApplicationModuleListener
  void onCareRelationshipStarted(CareRelationshipStarted event) {
    open(event.relationshipId(), event.patientId(), event.therapistId());
  }

  @ApplicationModuleListener
  void onCareRelationshipEnded(CareRelationshipEnded event) {
    conversations
        .findByCareRelationshipId(event.relationshipId())
        .ifPresent(
            conversation -> {
              conversation.close(clock.instant());
              conversations.save(conversation);
            });
  }

  @Transactional
  public Conversation open(UUID careRelationshipId, UUID patientId, UUID therapistId) {
    return conversations
        .findByCareRelationshipId(careRelationshipId)
        .orElseGet(
            () ->
                conversations.save(
                    new Conversation(careRelationshipId, patientId, therapistId, clock.instant())));
  }

  @Transactional(readOnly = true)
  public List<Conversation> forUser(UUID userId) {
    return conversations.findForUser(userId);
  }

  /**
   * The conversation, or 404 when the caller is not one of its two participants.
   *
   * <p>404 rather than 403 throughout: whether a given person is in therapy with a given therapist
   * is exactly the kind of fact an error code should not confirm.
   */
  @Transactional(readOnly = true)
  public Conversation requireParticipant(UUID conversationId, UUID userId) {
    return conversations
        .findById(conversationId)
        .filter(conversation -> conversation.involves(userId))
        .orElseThrow(NotFoundException::new);
  }

  @Transactional(readOnly = true)
  public long unreadCount(UUID conversationId, UUID userId) {
    return messages.countUnreadFor(conversationId, userId);
  }
}
