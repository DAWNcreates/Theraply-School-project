package com.theraply.sessions.domain;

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
 * What the therapist chooses to tell the patient about a session (section 5.8).
 *
 * <p>Written by the therapist, readable by both. This is the deliberate counterpart to a private
 * note: the brief requires the distinction between patient-visible and private therapist
 * information to be unmistakable in the API shape, so the two are separate resources, in separate
 * modules, with separate policies — never one table with a visibility flag that a future query
 * could forget to filter on (N2).
 *
 * <p>Encrypted at rest (N5).
 */
@Entity
@Table(name = "session_summary")
@Sensitive // clinical content, written about a patient
public class SessionSummary {

  @Id
  @Column(name = "session_id")
  private UUID sessionId;

  @Column(name = "patient_id", nullable = false, updatable = false)
  private UUID patientId;

  @Column(name = "therapist_id", nullable = false, updatable = false)
  private UUID therapistId;

  @Convert(converter = EncryptedStringConverter.class)
  @Column(nullable = false)
  private String content;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected SessionSummary() {}

  public SessionSummary(
      UUID sessionId, UUID patientId, UUID therapistId, String content, Instant now) {
    this.sessionId = sessionId;
    this.patientId = patientId;
    this.therapistId = therapistId;
    this.content = content;
    this.createdAt = now;
    this.updatedAt = now;
  }

  public void update(String content, Instant now) {
    this.content = content;
    this.updatedAt = now;
  }

  public boolean isVisibleTo(UUID userId) {
    return patientId.equals(userId) || therapistId.equals(userId);
  }

  /** Identifiers only; the summary is clinical content (N7). */
  @Override
  public String toString() {
    return "SessionSummary[sessionId=" + sessionId + "]";
  }

  public UUID getSessionId() {
    return sessionId;
  }

  public UUID getPatientId() {
    return patientId;
  }

  public UUID getTherapistId() {
    return therapistId;
  }

  public String getContent() {
    return content;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public Instant getUpdatedAt() {
    return updatedAt;
  }
}
