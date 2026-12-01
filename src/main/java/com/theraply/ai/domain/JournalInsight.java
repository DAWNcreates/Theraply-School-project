package com.theraply.ai.domain;

import com.theraply.shared.crypto.EncryptedStringConverter;
import com.theraply.shared.privacy.Sensitive;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * What the smart journal made of one entry (section 6.3).
 *
 * <p>Derived data, so it lives and dies with the entry: deleting the entry deletes this, and
 * withdrawing AI consent deletes it too (N3, N4). Emotions and themes are stored as
 * controlled-vocabulary codes, which is what lets the weekly dashboard be plain SQL; the only free
 * text — the reflection prompts — is encrypted (N5).
 */
@Entity
@Table(name = "ai_insight")
@Sensitive
public class JournalInsight {

  /** Where an analysis has got to. FAILED is a real outcome, not an empty READY. */
  public enum Status {
    PENDING,
    READY,
    FAILED
  }

  @Id private UUID id;

  @Column(name = "entry_id", nullable = false, updatable = false)
  private UUID entryId;

  @Column(name = "patient_id", nullable = false, updatable = false)
  private UUID patientId;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private Status status;

  @Column(length = 100)
  private String model;

  @Column(name = "prompt_version", length = 40)
  private String promptVersion;

  @Convert(converter = EncryptedStringConverter.class)
  @Column(name = "reflection_prompts")
  private String reflectionPrompts;

  @Column(name = "failure_code", length = 60)
  private String failureCode;

  @Column(nullable = false)
  private int attempts;

  @ElementCollection(fetch = FetchType.EAGER)
  @CollectionTable(
      name = "ai_insight_emotion",
      joinColumns = @JoinColumn(name = "insight_id", nullable = false))
  private Set<InsightEmotion> emotions = new LinkedHashSet<>();

  @ElementCollection(fetch = FetchType.EAGER)
  @CollectionTable(
      name = "ai_insight_theme",
      joinColumns = @JoinColumn(name = "insight_id", nullable = false))
  @Column(name = "theme", length = 40, nullable = false)
  private Set<String> themes = new LinkedHashSet<>();

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  protected JournalInsight() {}

  public JournalInsight(UUID entryId, UUID patientId, Instant now) {
    this.id = UUID.randomUUID();
    this.entryId = entryId;
    this.patientId = patientId;
    this.status = Status.PENDING;
    this.attempts = 0;
    this.createdAt = now;
    this.updatedAt = now;
  }

  /**
   * A fresh attempt on an entry that has been edited: whatever was there no longer describes it.
   */
  public void reset(Instant now) {
    this.status = Status.PENDING;
    this.failureCode = null;
    this.emotions.clear();
    this.themes.clear();
    this.reflectionPrompts = null;
    this.updatedAt = now;
  }

  public void startAttempt(Instant now) {
    this.attempts++;
    this.updatedAt = now;
  }

  /** A completed analysis. Callers pass terms that are already filtered to the vocabulary. */
  public void complete(
      List<InsightEmotion> emotions,
      List<String> themes,
      String reflectionPrompts,
      String model,
      String promptVersion,
      Instant now) {
    this.emotions = new LinkedHashSet<>(emotions);
    this.themes = new LinkedHashSet<>(themes);
    this.reflectionPrompts = reflectionPrompts;
    this.model = model;
    this.promptVersion = promptVersion;
    this.status = Status.READY;
    this.failureCode = null;
    this.updatedAt = now;
  }

  /**
   * The analysis did not produce anything usable. The entry is untouched; the patient is told the
   * insight is unavailable rather than shown something invented.
   */
  public void fail(String failureCode, Instant now) {
    this.status = Status.FAILED;
    this.failureCode = failureCode;
    this.updatedAt = now;
  }

  public UUID getId() {
    return id;
  }

  public UUID getEntryId() {
    return entryId;
  }

  public UUID getPatientId() {
    return patientId;
  }

  public Status getStatus() {
    return status;
  }

  public String getModel() {
    return model;
  }

  public String getPromptVersion() {
    return promptVersion;
  }

  public String getReflectionPrompts() {
    return reflectionPrompts;
  }

  public String getFailureCode() {
    return failureCode;
  }

  public int getAttempts() {
    return attempts;
  }

  public List<InsightEmotion> getEmotions() {
    return List.copyOf(new ArrayList<>(emotions));
  }

  public List<String> getThemes() {
    return List.copyOf(new ArrayList<>(themes));
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public Instant getUpdatedAt() {
    return updatedAt;
  }

  /** N7: an insight describes how someone felt; only identifiers belong in a log line. */
  @Override
  public String toString() {
    return "JournalInsight[id=" + id + ", entryId=" + entryId + ", status=" + status + "]";
  }
}
