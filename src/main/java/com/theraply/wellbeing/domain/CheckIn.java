package com.theraply.wellbeing.domain;

import com.theraply.shared.crypto.EncryptedStringConverter;
import com.theraply.shared.privacy.Sensitive;
import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * One self-reported check-in (section 5.10).
 *
 * <p>Every metric is optional. A patient having a bad day should be able to record their mood
 * without being made to fill in six other fields first, and a missing value is meaningfully
 * different from a zero.
 *
 * <p>Medication tracking is deliberately absent: the brief puts it behind a feature flag that is
 * off by default pending legal review, and an unused column holding medication data is a liability
 * rather than a head start. See {@code docs/OPEN_QUESTIONS.md} #8.
 */
@Entity
@Table(name = "check_in")
@Sensitive // self-reported mental-health metrics
public class CheckIn {

  @Id private UUID id;

  @Column(name = "patient_id", nullable = false, updatable = false)
  private UUID patientId;

  @Column(name = "occurred_at", nullable = false)
  private Instant occurredAt;

  @Column private Integer mood;

  @Column private Integer anxiety;

  @Column private Integer stress;

  @Column(name = "sleep_hours")
  private BigDecimal sleepHours;

  @Column private Integer energy;

  @Column(name = "social_activity")
  private Integer socialActivity;

  @Column(name = "exercise_minutes")
  private Integer exerciseMinutes;

  @Convert(converter = EncryptedStringConverter.class)
  @Column
  private String note;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  protected CheckIn() {}

  public CheckIn(
      UUID patientId,
      Instant occurredAt,
      Integer mood,
      Integer anxiety,
      Integer stress,
      BigDecimal sleepHours,
      Integer energy,
      Integer socialActivity,
      Integer exerciseMinutes,
      String note,
      Instant now) {
    this.id = UUID.randomUUID();
    this.patientId = patientId;
    this.occurredAt = occurredAt;
    this.mood = mood;
    this.anxiety = anxiety;
    this.stress = stress;
    this.sleepHours = sleepHours;
    this.energy = energy;
    this.socialActivity = socialActivity;
    this.exerciseMinutes = exerciseMinutes;
    this.note = note;
    this.createdAt = now;
  }

  /** Identifiers and time only; the note is the patient's own words (N7). */
  @Override
  public String toString() {
    return "CheckIn[id=" + id + ", occurredAt=" + occurredAt + "]";
  }

  public UUID getId() {
    return id;
  }

  public UUID getPatientId() {
    return patientId;
  }

  public Instant getOccurredAt() {
    return occurredAt;
  }

  public Integer getMood() {
    return mood;
  }

  public Integer getAnxiety() {
    return anxiety;
  }

  public Integer getStress() {
    return stress;
  }

  public BigDecimal getSleepHours() {
    return sleepHours;
  }

  public Integer getEnergy() {
    return energy;
  }

  public Integer getSocialActivity() {
    return socialActivity;
  }

  public Integer getExerciseMinutes() {
    return exerciseMinutes;
  }

  public String getNote() {
    return note;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
