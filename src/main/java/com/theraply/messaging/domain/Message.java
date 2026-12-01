package com.theraply.messaging.domain;

import com.theraply.messaging.MessageType;
import com.theraply.shared.privacy.Sensitive;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/**
 * One message.
 *
 * <p>The id is supplied by the client, which is what makes sending idempotent: a retry after a
 * dropped connection carries the same id and collides with the primary key instead of posting the
 * message twice (section 5.7).
 *
 * <p>The body is stored as plaintext — ADR-0003, option A, the owner's decision. It is still among
 * the most sensitive text in the product, so it never reaches a log, an error, an event payload or
 * a notification (N7); {@link #toString()} is the last line of that defence.
 */
@Entity
@Table(name = "message")
@Sensitive // the body is what a patient told their therapist
public class Message {

  @Id private UUID id;

  @Column(name = "conversation_id", nullable = false, updatable = false)
  private UUID conversationId;

  @Column(name = "sender_id", nullable = false, updatable = false)
  private UUID senderId;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, updatable = false)
  private MessageType type;

  @Column(updatable = false)
  private String body;

  @Column(name = "redacted_at")
  private Instant redactedAt;

  @Column(name = "attachment_id", updatable = false)
  private UUID attachmentId;

  @Column(name = "sent_at", nullable = false, updatable = false)
  private Instant sentAt;

  @Column(name = "read_at")
  private Instant readAt;

  protected Message() {}

  public Message(
      UUID id,
      UUID conversationId,
      UUID senderId,
      MessageType type,
      String body,
      UUID attachmentId,
      Instant sentAt) {
    if (type.isText() && (body == null || body.isBlank())) {
      throw new IllegalArgumentException("A text message needs a body");
    }
    if (!type.isText() && attachmentId == null) {
      throw new IllegalArgumentException("A " + type + " message needs an attachment");
    }
    this.id = id;
    this.conversationId = conversationId;
    this.senderId = senderId;
    this.type = type;
    this.body = type.isText() ? body : null;
    this.attachmentId = attachmentId;
    this.sentAt = sentAt;
  }

  /**
   * Erasure (N12): the sender's words are removed, the message stays so the conversation still
   * reads as a conversation. Empty rather than absent, because a text message must have a body.
   */
  public void redact(Instant now) {
    this.body = "";
    this.redactedAt = now;
  }

  public boolean isRedacted() {
    return redactedAt != null;
  }

  public Instant getRedactedAt() {
    return redactedAt;
  }

  /**
   * Marks the message read. Only the recipient can do this — a sender reading their own message
   * back would otherwise mark it read and the other party would never see it as unread.
   */
  public void markReadBy(UUID readerId, Instant now) {
    if (readAt == null && !senderId.equals(readerId)) {
      this.readAt = now;
    }
  }

  public boolean isReadableBy(UUID userId, UUID patientId, UUID therapistId) {
    return userId.equals(patientId) || userId.equals(therapistId);
  }

  /** Identifiers only. The body must never appear in a log line or an exception (N7). */
  @Override
  public String toString() {
    return "Message[id=" + id + ", conversationId=" + conversationId + ", type=" + type + "]";
  }

  public UUID getId() {
    return id;
  }

  public UUID getConversationId() {
    return conversationId;
  }

  public UUID getSenderId() {
    return senderId;
  }

  public MessageType getType() {
    return type;
  }

  public String getBody() {
    return body;
  }

  public UUID getAttachmentId() {
    return attachmentId;
  }

  public Instant getSentAt() {
    return sentAt;
  }

  public Instant getReadAt() {
    return readAt;
  }
}
