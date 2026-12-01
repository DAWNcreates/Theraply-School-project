package com.theraply.messaging;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/**
 * What other modules may ask the messaging module.
 *
 * <p>Counts and timestamps only. The therapist workspace needs to know that a patient has not been
 * in touch for a fortnight; it has no business knowing what was said, and there is no method here
 * that would let it find out (N7).
 */
public interface MessagingApi {

  /** How many messages this user has received and not read, across every conversation. */
  long unreadCountFor(UUID userId);

  /** When these two last exchanged a message, for the no-contact attention rule. */
  Optional<Instant> lastMessageAt(UUID patientId, UUID therapistId);

  /**
   * One message's text, for exactly two callers: the safety pipeline assessing a message after it
   * was delivered (section 6.4), and a moderation report snapshotting what was reported (section
   * 5.16). Anything else reading bodies through here would be the leak N7 exists to prevent.
   *
   * @return empty for a non-text message or an unknown id
   */
  Optional<MessageContent> messageContent(UUID messageId);

  /** Whether the user is one of the two people in the message's conversation. */
  boolean isParticipant(UUID messageId, UUID userId);

  /** A message's text and who it belongs to. Never logged (N7). */
  record MessageContent(UUID messageId, UUID patientId, UUID senderId, String body) {

    @Override
    public String toString() {
      return "MessageContent[messageId=" + messageId + "]";
    }
  }
}
