package com.theraply.wellbeing.domain;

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
 * A patient's answers to a worksheet (section 5.10).
 *
 * <p>A thought record asks what happened, what the patient thought, and what they felt. The answers
 * are among the most revealing text in the product, so they are encrypted as one JSON blob (N5) —
 * per-field columns would put the same content in the clear in an index.
 */
@Entity
@Table(name = "worksheet_submission")
@Sensitive // the patient's own answers about their thoughts and feelings
public class WorksheetSubmission {

  @Id
  @Column(name = "assignment_id")
  private UUID assignmentId;

  @Column(name = "patient_id", nullable = false, updatable = false)
  private UUID patientId;

  @Convert(converter = EncryptedStringConverter.class)
  @Column(nullable = false)
  private String answers;

  @Column(name = "submitted_at", nullable = false)
  private Instant submittedAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected WorksheetSubmission() {}

  public WorksheetSubmission(UUID assignmentId, UUID patientId, String answersJson, Instant now) {
    this.assignmentId = assignmentId;
    this.patientId = patientId;
    this.answers = answersJson;
    this.submittedAt = now;
    this.updatedAt = now;
  }

  public void revise(String answersJson, Instant now) {
    this.answers = answersJson;
    this.updatedAt = now;
  }

  /** Identifiers only (N7). */
  @Override
  public String toString() {
    return "WorksheetSubmission[assignmentId=" + assignmentId + "]";
  }

  public UUID getAssignmentId() {
    return assignmentId;
  }

  public UUID getPatientId() {
    return patientId;
  }

  public String getAnswers() {
    return answers;
  }

  public Instant getSubmittedAt() {
    return submittedAt;
  }

  public Instant getUpdatedAt() {
    return updatedAt;
  }
}
