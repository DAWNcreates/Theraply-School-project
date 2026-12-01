package com.theraply.safety.domain;

import com.theraply.safety.RiskLevel;
import com.theraply.safety.SafetySource;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * The record of one assessment: what was decided and by which layer. The assessed text is not here
 * and never was (N7).
 */
@Entity
@Table(name = "risk_assessment")
public class AssessmentRecord {

  @Id private UUID id;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, updatable = false)
  private SafetySource source;

  @Column(name = "source_ref", updatable = false)
  private UUID sourceRef;

  @Column(name = "patient_id", nullable = false, updatable = false)
  private UUID patientId;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, updatable = false)
  private RiskLevel level;

  @Enumerated(EnumType.STRING)
  @Column(name = "rule_level", nullable = false, updatable = false)
  private RiskLevel ruleLevel;

  @Enumerated(EnumType.STRING)
  @Column(name = "classifier_level", updatable = false)
  private RiskLevel classifierLevel;

  @Column(nullable = false, updatable = false)
  private String categories;

  @Column(updatable = false)
  private BigDecimal confidence;

  @Column(nullable = false, updatable = false)
  private boolean degraded;

  @Column(name = "lexicon_version", nullable = false, updatable = false)
  private String lexiconVersion;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  protected AssessmentRecord() {}

  public AssessmentRecord(
      SafetySource source,
      UUID sourceRef,
      UUID patientId,
      RiskLevel level,
      RiskLevel ruleLevel,
      RiskLevel classifierLevel,
      List<String> categories,
      Double confidence,
      boolean degraded,
      String lexiconVersion,
      Instant now) {
    this.id = UUID.randomUUID();
    this.source = source;
    this.sourceRef = sourceRef;
    this.patientId = patientId;
    this.level = level;
    this.ruleLevel = ruleLevel;
    this.classifierLevel = classifierLevel;
    this.categories = String.join(",", categories);
    this.confidence =
        confidence == null
            ? null
            : BigDecimal.valueOf(confidence).setScale(3, RoundingMode.HALF_UP);
    this.degraded = degraded;
    this.lexiconVersion = lexiconVersion;
    this.createdAt = now;
  }

  public UUID getId() {
    return id;
  }

  public SafetySource getSource() {
    return source;
  }

  public UUID getSourceRef() {
    return sourceRef;
  }

  public UUID getPatientId() {
    return patientId;
  }

  public RiskLevel getLevel() {
    return level;
  }

  public RiskLevel getRuleLevel() {
    return ruleLevel;
  }

  public RiskLevel getClassifierLevel() {
    return classifierLevel;
  }

  public List<String> getCategories() {
    return categories.isBlank() ? List.of() : List.of(categories.split(","));
  }

  public boolean isDegraded() {
    return degraded;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
