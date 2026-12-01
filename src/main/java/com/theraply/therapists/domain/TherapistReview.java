package com.theraply.therapists.domain;

import com.theraply.shared.privacy.Sensitive;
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
 * A patient's review of a therapist (section 5.3).
 *
 * <p>Only a patient who has actually completed a session may write one, and only one per therapist,
 * editable afterwards. A moderator may hide a review; the reason is internal and is never shown to
 * the patient or the therapist.
 *
 * <p>The comment is free text written by a patient about their care, so it is treated as sensitive
 * even though it is published: it must not turn up in a log line or an error message (N7).
 */
@Entity
@Table(name = "therapist_review")
@Sensitive // free text a patient wrote about their therapy
public class TherapistReview {

  public enum Status {
    PUBLISHED,
    HIDDEN
  }

  @Id private UUID id;

  @Column(name = "patient_id", nullable = false, updatable = false)
  private UUID patientId;

  @Column(name = "therapist_id", nullable = false, updatable = false)
  private UUID therapistId;

  @Column(nullable = false)
  private int rating;

  @Column private String comment;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private Status status = Status.PUBLISHED;

  @Column(name = "hidden_reason")
  private String hiddenReason;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected TherapistReview() {}

  public TherapistReview(
      UUID patientId, UUID therapistId, int rating, String comment, Instant now) {
    requireValidRating(rating);
    this.id = UUID.randomUUID();
    this.patientId = patientId;
    this.therapistId = therapistId;
    this.rating = rating;
    this.comment = comment;
    this.createdAt = now;
    this.updatedAt = now;
  }

  /** Editing republishes: a patient correcting their own words should not stay hidden. */
  public void update(int rating, String comment, Instant now) {
    requireValidRating(rating);
    this.rating = rating;
    this.comment = comment;
    this.updatedAt = now;
  }

  public void hide(String reason, Instant now) {
    this.status = Status.HIDDEN;
    this.hiddenReason = reason;
    this.updatedAt = now;
  }

  public void publish(Instant now) {
    this.status = Status.PUBLISHED;
    this.hiddenReason = null;
    this.updatedAt = now;
  }

  public boolean isPublished() {
    return status == Status.PUBLISHED;
  }

  private static void requireValidRating(int rating) {
    if (rating < 1 || rating > 5) {
      throw new IllegalArgumentException("A rating must be between 1 and 5");
    }
  }

  /** Identifiers and the rating only; the comment is the patient's words (N7). */
  @Override
  public String toString() {
    return "TherapistReview[id=" + id + ", rating=" + rating + ", status=" + status + "]";
  }

  public UUID getId() {
    return id;
  }

  public UUID getPatientId() {
    return patientId;
  }

  public UUID getTherapistId() {
    return therapistId;
  }

  public int getRating() {
    return rating;
  }

  public String getComment() {
    return comment;
  }

  public Status getStatus() {
    return status;
  }

  public String getHiddenReason() {
    return hiddenReason;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public Instant getUpdatedAt() {
    return updatedAt;
  }
}
