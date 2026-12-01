package com.theraply.clinical.domain;

import com.theraply.shared.crypto.EncryptedStringConverter;
import com.theraply.shared.privacy.Sensitive;
import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/**
 * A superseded version of a private note (section 5.9): edits append rather than overwrite, so the
 * clinical record keeps its history and a note cannot be quietly rewritten after the fact.
 *
 * <p>Encrypted and restricted exactly like the note it belongs to — a revision is the same content,
 * and an audit trail that leaked what it was protecting would be worse than none.
 */
@Entity
@Table(name = "private_note_revision")
@Sensitive // a previous version of the most restricted content in the product
public class PrivateNoteRevision {

  @Id private UUID id;

  @Column(name = "note_id", nullable = false, updatable = false)
  private UUID noteId;

  @Column(nullable = false, updatable = false)
  private int revision;

  @Convert(converter = EncryptedStringConverter.class)
  @Column(nullable = false, updatable = false)
  private String content;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  protected PrivateNoteRevision() {}

  public PrivateNoteRevision(UUID noteId, int revision, String content, Instant now) {
    this.id = UUID.randomUUID();
    this.noteId = noteId;
    this.revision = revision;
    this.content = content;
    this.createdAt = now;
  }

  /** Identifiers only (N7). */
  @Override
  public String toString() {
    return "PrivateNoteRevision[noteId=" + noteId + ", revision=" + revision + "]";
  }

  public UUID getId() {
    return id;
  }

  public UUID getNoteId() {
    return noteId;
  }

  public int getRevision() {
    return revision;
  }

  public String getContent() {
    return content;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
