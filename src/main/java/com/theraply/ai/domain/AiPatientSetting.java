package com.theraply.ai.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/**
 * What one patient has switched on (section 6.3).
 *
 * <p>An absent row means the smart journal is off: opt-in is opt-in, and a missing row is never
 * read as consent. AI consent (N4/N11) is separate and checked at every call — this only records
 * what the patient asked for, not what they are permitted.
 */
@Entity
@Table(name = "ai_patient_setting")
public class AiPatientSetting {

  @Id
  @Column(name = "patient_id")
  private UUID patientId;

  @Column(name = "smart_journal", nullable = false)
  private boolean smartJournal;

  @Column(name = "personal_rag", nullable = false)
  private boolean personalRag;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  protected AiPatientSetting() {}

  public AiPatientSetting(UUID patientId, Instant now) {
    this.patientId = patientId;
    this.smartJournal = false;
    this.personalRag = true;
    this.updatedAt = now;
  }

  public void update(Boolean smartJournal, Boolean personalRag, Instant now) {
    if (smartJournal != null) {
      this.smartJournal = smartJournal;
    }
    if (personalRag != null) {
      this.personalRag = personalRag;
    }
    this.updatedAt = now;
  }

  public UUID getPatientId() {
    return patientId;
  }

  public boolean isSmartJournal() {
    return smartJournal;
  }

  public boolean isPersonalRag() {
    return personalRag;
  }

  public Instant getUpdatedAt() {
    return updatedAt;
  }
}
