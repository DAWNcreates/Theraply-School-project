package com.theraply.wellbeing.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * A patient ticking off an activity on a given day (section 5.10).
 *
 * <p>Keyed by activity and date, so ticking twice is the same tick — a person tapping a button
 * again because they were not sure it registered should not count as two.
 */
@Entity
@Table(name = "activity_log")
public class ActivityLog {

  @Id private UUID id;

  @Column(name = "activity_id", nullable = false, updatable = false)
  private UUID activityId;

  @Column(name = "patient_id", nullable = false, updatable = false)
  private UUID patientId;

  @Column(name = "occurred_on", nullable = false, updatable = false)
  private LocalDate occurredOn;

  @Column(nullable = false)
  private boolean completed = true;

  @Column private String note;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  protected ActivityLog() {}

  public ActivityLog(
      UUID activityId,
      UUID patientId,
      LocalDate occurredOn,
      boolean completed,
      String note,
      Instant now) {
    this.id = UUID.randomUUID();
    this.activityId = activityId;
    this.patientId = patientId;
    this.occurredOn = occurredOn;
    this.completed = completed;
    this.note = note;
    this.createdAt = now;
  }

  public void update(boolean completed, String note) {
    this.completed = completed;
    this.note = note;
  }

  public UUID getId() {
    return id;
  }

  public UUID getActivityId() {
    return activityId;
  }

  public UUID getPatientId() {
    return patientId;
  }

  public LocalDate getOccurredOn() {
    return occurredOn;
  }

  public boolean isCompleted() {
    return completed;
  }

  public String getNote() {
    return note;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
