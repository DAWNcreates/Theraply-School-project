package com.theraply.messaging.domain;

import com.theraply.messaging.ConversationStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.UUID;

/**
 * The thread between one patient and one therapist, one per care relationship (section 5.7).
 *
 * <p>The two participants are copied onto the row rather than reached through the care module,
 * because authorization runs on every message read and must not depend on a join that could be
 * forgotten. The care relationship still decides what a therapist may see once it has ended —
 * {@link ConversationStatus#READ_ONLY} only stops new messages.
 */
@Entity
@Table(name = "conversation")
public class Conversation {

  @Id private UUID id;

  @Column(name = "care_relationship_id", nullable = false, updatable = false)
  private UUID careRelationshipId;

  @Column(name = "patient_id", nullable = false, updatable = false)
  private UUID patientId;

  @Column(name = "therapist_id", nullable = false, updatable = false)
  private UUID therapistId;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private ConversationStatus status = ConversationStatus.OPEN;

  @Column(name = "last_message_at")
  private Instant lastMessageAt;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected Conversation() {}

  public Conversation(UUID careRelationshipId, UUID patientId, UUID therapistId, Instant now) {
    this.id = UUID.randomUUID();
    this.careRelationshipId = careRelationshipId;
    this.patientId = patientId;
    this.therapistId = therapistId;
    this.status = ConversationStatus.OPEN;
    this.createdAt = now;
    this.updatedAt = now;
  }

  /** Closes the thread to new messages. Idempotent: ending a relationship twice is not an error. */
  public void close(Instant now) {
    if (status.canTransitionTo(ConversationStatus.READ_ONLY)) {
      this.status = ConversationStatus.READ_ONLY;
      this.updatedAt = now;
    }
  }

  public void recordMessage(Instant sentAt) {
    if (lastMessageAt == null || sentAt.isAfter(lastMessageAt)) {
      this.lastMessageAt = sentAt;
    }
    this.updatedAt = sentAt;
  }

  public boolean involves(UUID userId) {
    return patientId.equals(userId) || therapistId.equals(userId);
  }

  /** The other party, for notifications and read receipts. */
  public UUID counterpartOf(UUID userId) {
    return patientId.equals(userId) ? therapistId : patientId;
  }

  public UUID getId() {
    return id;
  }

  public UUID getCareRelationshipId() {
    return careRelationshipId;
  }

  public UUID getPatientId() {
    return patientId;
  }

  public UUID getTherapistId() {
    return therapistId;
  }

  public ConversationStatus getStatus() {
    return status;
  }

  public Instant getLastMessageAt() {
    return lastMessageAt;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
