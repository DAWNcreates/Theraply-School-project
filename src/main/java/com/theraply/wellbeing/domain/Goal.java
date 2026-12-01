package com.theraply.wellbeing.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.time.LocalDate;
import java.util.EnumSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Something the patient is working towards (section 5.10).
 *
 * <p>Goals, the activities under them and the logs against those activities are one model rather
 * than separate "goals", "habits" and "progress" features. A habit is an activity that recurs; a
 * task is one that does not. Keeping them together is what lets progress roll up without joining
 * three parallel silos.
 */
@Entity
@Table(name = "goal")
public class Goal {

  public enum Status {
    ACTIVE,
    ACHIEVED,
    PAUSED,
    ABANDONED;

    private static final Map<Status, Set<Status>> ALLOWED =
        Map.of(
            ACTIVE, EnumSet.of(ACHIEVED, PAUSED, ABANDONED),
            PAUSED, EnumSet.of(ACTIVE, ABANDONED),
            // Reachable again: a patient may find a goal they thought done needs more work.
            ACHIEVED, EnumSet.of(ACTIVE),
            ABANDONED, EnumSet.of(ACTIVE));

    /** The explicit transition table (architecture rule 4). */
    public boolean canTransitionTo(Status target) {
      return ALLOWED.getOrDefault(this, Set.of()).contains(target);
    }
  }

  @Id private UUID id;

  @Column(name = "patient_id", nullable = false, updatable = false)
  private UUID patientId;

  @Column(nullable = false)
  private String title;

  @Column private String category;

  @Column(name = "target_date")
  private LocalDate targetDate;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private Status status = Status.ACTIVE;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected Goal() {}

  public Goal(UUID patientId, String title, String category, LocalDate targetDate, Instant now) {
    this.id = UUID.randomUUID();
    this.patientId = patientId;
    this.title = title;
    this.category = category;
    this.targetDate = targetDate;
    this.createdAt = now;
    this.updatedAt = now;
  }

  public void update(String title, String category, LocalDate targetDate, Instant now) {
    this.title = title;
    this.category = category;
    this.targetDate = targetDate;
    this.updatedAt = now;
  }

  /**
   * @throws IllegalStateException when the transition is not in the table
   */
  public void changeStatus(Status target, Instant now) {
    if (status == target) {
      return;
    }
    if (!status.canTransitionTo(target)) {
      throw new IllegalStateException("Cannot move a goal from " + status + " to " + target);
    }
    this.status = target;
    this.updatedAt = now;
  }

  public boolean isOwnedBy(UUID patientId) {
    return this.patientId.equals(patientId);
  }

  public UUID getId() {
    return id;
  }

  public UUID getPatientId() {
    return patientId;
  }

  public String getTitle() {
    return title;
  }

  public String getCategory() {
    return category;
  }

  public LocalDate getTargetDate() {
    return targetDate;
  }

  public Status getStatus() {
    return status;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public Instant getUpdatedAt() {
    return updatedAt;
  }
}
