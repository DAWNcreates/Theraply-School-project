package com.theraply.wellbeing.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.EnumSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** A worksheet given to a patient, and how far through it they are (section 5.10). */
@Entity
@Table(name = "worksheet_assignment")
public class WorksheetAssignment {

  public enum Status {
    ASSIGNED,
    IN_PROGRESS,
    SUBMITTED,
    REVIEWED;

    private static final Map<Status, Set<Status>> ALLOWED =
        Map.of(
            ASSIGNED, EnumSet.of(IN_PROGRESS, SUBMITTED),
            IN_PROGRESS, EnumSet.of(SUBMITTED),
            // A patient may revise after submitting, until the therapist has reviewed it.
            SUBMITTED, EnumSet.of(IN_PROGRESS, REVIEWED),
            REVIEWED, EnumSet.noneOf(Status.class));

    /** The explicit transition table (architecture rule 4). */
    public boolean canTransitionTo(Status target) {
      return ALLOWED.getOrDefault(this, Set.of()).contains(target);
    }

    public boolean isOutstanding() {
      return this == ASSIGNED || this == IN_PROGRESS;
    }
  }

  @Id private UUID id;

  @Column(name = "template_id", nullable = false, updatable = false)
  private UUID templateId;

  @Column(name = "patient_id", nullable = false, updatable = false)
  private UUID patientId;

  @Column(name = "therapist_id", nullable = false, updatable = false)
  private UUID therapistId;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private Status status = Status.ASSIGNED;

  @Column(name = "due_at")
  private Instant dueAt;

  @Column(name = "assigned_at", nullable = false)
  private Instant assignedAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected WorksheetAssignment() {}

  public WorksheetAssignment(
      UUID templateId, UUID patientId, UUID therapistId, Instant dueAt, Instant now) {
    this.id = UUID.randomUUID();
    this.templateId = templateId;
    this.patientId = patientId;
    this.therapistId = therapistId;
    this.dueAt = dueAt;
    this.assignedAt = now;
    this.updatedAt = now;
  }

  /**
   * @throws IllegalStateException when the transition is not in the table
   */
  public void transitionTo(Status target, Instant now) {
    if (status == target) {
      return;
    }
    if (!status.canTransitionTo(target)) {
      throw new IllegalStateException("Cannot move a worksheet from " + status + " to " + target);
    }
    this.status = target;
    this.updatedAt = now;
  }

  public boolean isOverdue(Instant now) {
    return dueAt != null && status.isOutstanding() && now.isAfter(dueAt);
  }

  public boolean involves(UUID userId) {
    return patientId.equals(userId) || therapistId.equals(userId);
  }

  public UUID getId() {
    return id;
  }

  public UUID getTemplateId() {
    return templateId;
  }

  public UUID getPatientId() {
    return patientId;
  }

  public UUID getTherapistId() {
    return therapistId;
  }

  public Status getStatus() {
    return status;
  }

  public Instant getDueAt() {
    return dueAt;
  }

  public Instant getAssignedAt() {
    return assignedAt;
  }

  public Instant getUpdatedAt() {
    return updatedAt;
  }
}
