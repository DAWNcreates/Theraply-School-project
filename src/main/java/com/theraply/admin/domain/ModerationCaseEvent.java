package com.theraply.admin.domain;

import com.theraply.shared.crypto.EncryptedStringConverter;
import com.theraply.shared.privacy.Sensitive;
import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** One entry on a moderation case's timeline (section 5.16). Append-only. */
@Entity
@Table(name = "moderation_case_event")
@Sensitive // a moderator's note can paraphrase the content under review
public class ModerationCaseEvent {

  @Id private UUID id;

  @Column(name = "case_id", nullable = false, updatable = false)
  private UUID caseId;

  @Column(name = "actor_id", nullable = false, updatable = false)
  private UUID actorId;

  @Column(nullable = false, updatable = false)
  private String kind;

  @Convert(converter = EncryptedStringConverter.class)
  @Column(updatable = false)
  private String note;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  protected ModerationCaseEvent() {}

  public ModerationCaseEvent(UUID caseId, UUID actorId, String kind, String note, Instant now) {
    this.id = UUID.randomUUID();
    this.caseId = caseId;
    this.actorId = actorId;
    this.kind = kind;
    this.note = note;
    this.createdAt = now;
  }

  @Override
  public String toString() {
    return "ModerationCaseEvent[caseId=" + caseId + ", kind=" + kind + "]";
  }

  public UUID getId() {
    return id;
  }

  public UUID getCaseId() {
    return caseId;
  }

  public UUID getActorId() {
    return actorId;
  }

  public String getKind() {
    return kind;
  }

  public String getNote() {
    return note;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
