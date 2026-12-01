package com.theraply.wellbeing.domain;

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
 * Something the patient actually does towards a goal: a recurring habit or a one-off task (section
 * 5.10).
 */
@Entity
@Table(name = "goal_activity")
public class GoalActivity {

  public enum Kind {
    /** Repeats on a schedule. */
    HABIT,
    /** Done once. */
    TASK
  }

  public enum Recurrence {
    DAILY,
    WEEKLY,
    MONTHLY;

    /** How many days one period covers, for progress roll-ups. */
    public int days() {
      return switch (this) {
        case DAILY -> 1;
        case WEEKLY -> 7;
        case MONTHLY -> 30;
      };
    }
  }

  @Id private UUID id;

  @Column(name = "goal_id", nullable = false, updatable = false)
  private UUID goalId;

  @Column(nullable = false)
  private String title;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private Kind kind;

  @Enumerated(EnumType.STRING)
  @Column
  private Recurrence recurrence;

  @Column(name = "target_count")
  private Integer targetCount;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected GoalActivity() {}

  public GoalActivity(
      UUID goalId,
      String title,
      Kind kind,
      Recurrence recurrence,
      Integer targetCount,
      Instant now) {
    if (kind == Kind.HABIT && recurrence == null) {
      throw new IllegalArgumentException("A habit needs a recurrence");
    }
    this.id = UUID.randomUUID();
    this.goalId = goalId;
    this.title = title;
    this.kind = kind;
    this.recurrence = recurrence;
    this.targetCount = targetCount;
    this.createdAt = now;
    this.updatedAt = now;
  }

  public UUID getId() {
    return id;
  }

  public UUID getGoalId() {
    return goalId;
  }

  public String getTitle() {
    return title;
  }

  public Kind getKind() {
    return kind;
  }

  public Recurrence getRecurrence() {
    return recurrence;
  }

  public Integer getTargetCount() {
    return targetCount;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
