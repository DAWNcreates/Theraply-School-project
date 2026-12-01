package com.theraply.messaging;

import java.time.Instant;
import java.util.UUID;

/**
 * Published when a message is sent, so the safety module can assess it and notifications can tell
 * the other party (sections 5.7, 6.4).
 *
 * <p>Deliberately carries identifiers only, not the body. A listener that needs the text must read
 * it from the messaging module, which makes every such read an explicit, reviewable decision rather
 * than a side effect of subscribing to an event (N7).
 *
 * <p>Assessment never blocks delivery: the message is already committed by the time this is
 * delivered, and a safety listener may flag or escalate but never withhold human contact (N13).
 */
public record MessageSent(
    UUID messageId,
    UUID conversationId,
    UUID senderId,
    UUID recipientId,
    MessageType type,
    Instant sentAt) {}
