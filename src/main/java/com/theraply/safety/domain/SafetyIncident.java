package com.theraply.safety.domain;

import com.theraply.safety.RiskLevel;
import com.theraply.safety.SafetySource;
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

/**
 * Something the safety pipeline decided a person should look at (section 6.4).
 *
 * <p>OPEN, ACKNOWLEDGED, IN_REVIEW, RESOLVED, each with its own timestamp, so how long an urgent
 * incident waited for a human is measurable rather than a matter of recollection.
 */
@Entity
@Table(name = "safety_incident")
public class SafetyIncident {

  public enum Kind {
    /** The assessment reached a level the policy says needs a person. */
    RISK,
    /** The classifier failed on an AI path and the platform fell back to its safe response. */
    SAFETY_DEGRADED
  }

  public enum Status {
    OPEN,
    ACKNOWLEDGED,
    IN_REVIEW,
    RESOLVED;

    private static final Map<Status, Set<Status>> ALLOWED =
        Map.of(
            OPEN, EnumSet.of(ACKNOWLEDGED, IN_REVIEW, RESOLVED),
            ACKNOWLEDGED, EnumSet.of(IN_REVIEW, RESOLVED),
            IN_REVIEW, EnumSet.of(RESOLVED),
            RESOLVED, EnumSet.noneOf(Status.class));

    /** The explicit transition table (architecture rule 4). */
    public boolean canTransitionTo(Status target) {
      return ALLOWED.getOrDefault(this, Set.of()).contains(target);
    }
  }

  @Id private UUID id;

  @Column(name = "patient_id", nullable = false, updatable = false)
  private UUID patientId;

  @Column(name = "assessment_id", updatable = false)
  private UUID assessmentId;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, updatable = false)
  private Kind kind;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, updatable = false)
  private RiskLevel level;

  @Column(nullable = false, updatable = false)
  private boolean urgent;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private Status status = Status.OPEN;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, updatable = false)
  private SafetySource source;

  @Column(name = "source_ref", updatable = false)
  private UUID sourceRef;

  @Column(name = "opened_at", nullable = false, updatable = false)
  private Instant openedAt;

  @Column(name = "acknowledged_at")
  private Instant acknowledgedAt;

  @Column(name = "acknowledged_by")
  private UUID acknowledgedBy;

  @Column(name = "review_started_at")
  private Instant reviewStartedAt;

  @Column(name = "resolved_at")
  private Instant resolvedAt;

  @Column(name = "resolved_by")
  private UUID resolvedBy;

  @Column(name = "resolution_code")
  private String resolutionCode;

  @Version private long version;

  protected SafetyIncident() {}

  public SafetyIncident(
      UUID patientId,
      UUID assessmentId,
      Kind kind,
      RiskLevel level,
      boolean urgent,
      SafetySource source,
      UUID sourceRef,
      Instant now) {
    this.id = UUID.randomUUID();
    this.patientId = patientId;
    this.assessmentId = assessmentId;
    this.kind = kind;
    this.level = level;
    this.urgent = urgent;
    this.source = source;
    this.sourceRef = sourceRef;
    this.openedAt = now;
  }

  public void acknowledge(UUID actorId, Instant now) {
    transitionTo(Status.ACKNOWLEDGED);
    this.acknowledgedBy = actorId;
    this.acknowledgedAt = now;
  }

  public void startReview(Instant now) {
    transitionTo(Status.IN_REVIEW);
    this.reviewStartedAt = now;
  }

  public void resolve(UUID actorId, String resolutionCode, Instant now) {
    transitionTo(Status.RESOLVED);
    this.resolvedBy = actorId;
    this.resolutionCode = resolutionCode;
    this.resolvedAt = now;
  }

  private void transitionTo(Status target) {
    if (!status.canTransitionTo(target)) {
      throw new IllegalStateException("Cannot move an incident from " + status + " to " + target);
    }
    this.status = target;
  }

  public boolean isOpen() {
    return status != Status.RESOLVED;
  }

  public UUID getId() {
    return id;
  }

  public UUID getPatientId() {
    return patientId;
  }

  public UUID getAssessmentId() {
    return assessmentId;
  }

  public Kind getKind() {
    return kind;
  }

  public RiskLevel getLevel() {
    return level;
  }

  public boolean isUrgent() {
    return urgent;
  }

  public Status getStatus() {
    return status;
  }

  public SafetySource getSource() {
    return source;
  }

  public UUID getSourceRef() {
    return sourceRef;
  }

  public Instant getOpenedAt() {
    return openedAt;
  }

  public Instant getAcknowledgedAt() {
    return acknowledgedAt;
  }

  public UUID getAcknowledgedBy() {
    return acknowledgedBy;
  }

  public Instant getReviewStartedAt() {
    return reviewStartedAt;
  }

  public Instant getResolvedAt() {
    return resolvedAt;
  }

  public UUID getResolvedBy() {
    return resolvedBy;
  }

  public String getResolutionCode() {
    return resolutionCode;
  }
}
