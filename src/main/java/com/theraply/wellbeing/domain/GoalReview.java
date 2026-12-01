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
 * A therapist's comment on a patient's goal (section 5.10).
 *
 * <p>Patient-visible by design: this is feedback written <em>for</em> the patient. Anything the
 * therapist wants to keep to themselves belongs in a private note, in the clinical module (N2).
 * Encrypted at rest all the same, because it is still clinical content about a person.
 */
@Entity
@Table(name = "goal_review")
@Sensitive // clinical feedback about a patient
public class GoalReview {

  @Id private UUID id;

  @Column(name = "goal_id", nullable = false, updatable = false)
  private UUID goalId;

  @Column(name = "therapist_id", nullable = false, updatable = false)
  private UUID therapistId;

  @Convert(converter = EncryptedStringConverter.class)
  @Column(nullable = false, updatable = false)
  private String comment;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  protected GoalReview() {}

  public GoalReview(UUID goalId, UUID therapistId, String comment, Instant now) {
    this.id = UUID.randomUUID();
    this.goalId = goalId;
    this.therapistId = therapistId;
    this.comment = comment;
    this.createdAt = now;
  }

  /** Identifiers only (N7). */
  @Override
  public String toString() {
    return "GoalReview[id=" + id + ", goalId=" + goalId + "]";
  }

  public UUID getId() {
    return id;
  }

  public UUID getGoalId() {
    return goalId;
  }

  public UUID getTherapistId() {
    return therapistId;
  }

  public String getComment() {
    return comment;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
