package com.theraply.wellbeing.domain;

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
 * A therapist's feedback on a submitted worksheet (section 5.10).
 *
 * <p>Written for the patient to read, which is what separates it from a private note (N2).
 */
@Entity
@Table(name = "worksheet_review")
@Sensitive // clinical feedback about a patient
public class WorksheetReview {

  @Id
  @Column(name = "assignment_id")
  private UUID assignmentId;

  @Column(name = "therapist_id", nullable = false, updatable = false)
  private UUID therapistId;

  @Convert(converter = EncryptedStringConverter.class)
  @Column(nullable = false)
  private String comment;

  @Column(name = "reviewed_at", nullable = false)
  private Instant reviewedAt;

  protected WorksheetReview() {}

  public WorksheetReview(UUID assignmentId, UUID therapistId, String comment, Instant now) {
    this.assignmentId = assignmentId;
    this.therapistId = therapistId;
    this.comment = comment;
    this.reviewedAt = now;
  }

  /** Identifiers only (N7). */
  @Override
  public String toString() {
    return "WorksheetReview[assignmentId=" + assignmentId + "]";
  }

  public UUID getAssignmentId() {
    return assignmentId;
  }

  public UUID getTherapistId() {
    return therapistId;
  }

  public String getComment() {
    return comment;
  }

  public Instant getReviewedAt() {
    return reviewedAt;
  }
}
