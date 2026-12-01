package com.theraply.clinical.domain;

import com.theraply.shared.crypto.EncryptedStringConverter;
import com.theraply.shared.privacy.Sensitive;
import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.UUID;

/**
 * A therapist's private note about a patient (section 5.9, N2).
 *
 * <p>This is the most restricted data in the product. Only the therapist who wrote it may read or
 * write it — not the patient, not another therapist who later treats the same patient, not an
 * administrator, and not any export, search index, RAG retrieval or analytics query. The isolation
 * is structural rather than a matter of remembering a filter:
 *
 * <ul>
 *   <li>it lives in its own module with no patient-facing controller;
 *   <li>every lookup takes the author's id as part of the key, not as an afterthought;
 *   <li>the content is encrypted at rest (N5) and never appears in {@link #toString()} (N7);
 *   <li>every read is audited (N6).
 * </ul>
 *
 * <p>Edits append a revision rather than overwriting, so the clinical record keeps its history.
 */
@Entity
@Table(name = "private_note")
@Sensitive // the most restricted content in the product
public class PrivateNote {

  @Id private UUID id;

  @Column(name = "therapist_id", nullable = false, updatable = false)
  private UUID therapistId;

  @Column(name = "patient_id", nullable = false, updatable = false)
  private UUID patientId;

  @Column(name = "session_id", updatable = false)
  private UUID sessionId;

  @Convert(converter = EncryptedStringConverter.class)
  @Column(nullable = false)
  private String content;

  @Column(nullable = false)
  private int revision = 1;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected PrivateNote() {}

  public PrivateNote(
      UUID therapistId, UUID patientId, UUID sessionId, String content, Instant now) {
    this.id = UUID.randomUUID();
    this.therapistId = therapistId;
    this.patientId = patientId;
    this.sessionId = sessionId;
    this.content = content;
    this.createdAt = now;
    this.updatedAt = now;
  }

  /**
   * Replaces the content and advances the revision. The caller is responsible for storing the
   * previous text as a {@link PrivateNoteRevision} first.
   */
  public void revise(String content, Instant now) {
    this.content = content;
    this.revision++;
    this.updatedAt = now;
  }

  /**
   * The only authorization question this aggregate answers. There is deliberately no {@code
   * isVisibleTo(userId)} that could accidentally be satisfied by a patient.
   */
  public boolean isAuthoredBy(UUID therapistId) {
    return this.therapistId.equals(therapistId);
  }

  /** Identifiers only. The content must never reach a log, an error or a stack trace (N7). */
  @Override
  public String toString() {
    return "PrivateNote[id=" + id + ", revision=" + revision + "]";
  }

  public UUID getId() {
    return id;
  }

  public UUID getTherapistId() {
    return therapistId;
  }

  public UUID getPatientId() {
    return patientId;
  }

  public UUID getSessionId() {
    return sessionId;
  }

  public String getContent() {
    return content;
  }

  public int getRevision() {
    return revision;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public Instant getUpdatedAt() {
    return updatedAt;
  }
}
