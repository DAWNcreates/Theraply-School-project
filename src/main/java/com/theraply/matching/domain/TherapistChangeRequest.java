package com.theraply.matching.domain;

import com.theraply.matching.ChangeRequestStatus;
import com.theraply.shared.crypto.EncryptedStringConverter;
import com.theraply.shared.privacy.Sensitive;
import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.UUID;

/**
 * A patient asking to change therapist (section 5.5).
 *
 * <p>The reason belongs to the patient and to nobody else. Section 6.1 step 6 is explicit that it
 * is never shown to therapists, so it is encrypted at rest (N5), excluded from {@link #toString()}
 * (N7), and has no accessor that any therapist-facing code path can reach — the API returns it only
 * to the patient who wrote it.
 */
@Entity
@Table(name = "therapist_change_request")
@Sensitive // carries the patient's private reason for leaving a therapist
public class TherapistChangeRequest {

  @Id private UUID id;

  @Column(name = "patient_id", nullable = false, updatable = false)
  private UUID patientId;

  @Column(name = "current_relationship_id", updatable = false)
  private UUID currentRelationshipId;

  @Convert(converter = EncryptedStringConverter.class)
  @Column(name = "reason")
  private String reason;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private ChangeRequestStatus status = ChangeRequestStatus.OPEN;

  @Column(name = "match_run_id")
  private UUID matchRunId;

  @Column(name = "new_relationship_id")
  private UUID newRelationshipId;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "resolved_at")
  private Instant resolvedAt;

  @Version private long version;

  protected TherapistChangeRequest() {}

  public TherapistChangeRequest(
      UUID patientId, UUID currentRelationshipId, String reason, Instant now) {
    this.id = UUID.randomUUID();
    this.patientId = patientId;
    this.currentRelationshipId = currentRelationshipId;
    this.reason = reason;
    this.status = ChangeRequestStatus.OPEN;
    this.createdAt = now;
  }

  /** Points the request at the recommendations the patient is currently looking at. */
  public void attachRun(UUID matchRunId) {
    this.matchRunId = matchRunId;
  }

  /** Lets a patient revise what they wrote while the request is still open. */
  public void updateReason(String reason) {
    requireOpen();
    this.reason = reason;
  }

  public void resolve(UUID newRelationshipId, Instant now) {
    transitionTo(ChangeRequestStatus.RESOLVED);
    this.newRelationshipId = newRelationshipId;
    this.resolvedAt = now;
  }

  public void cancel(Instant now) {
    transitionTo(ChangeRequestStatus.CANCELLED);
    this.resolvedAt = now;
  }

  private void transitionTo(ChangeRequestStatus target) {
    if (!status.canTransitionTo(target)) {
      throw new IllegalStateException(
          "Cannot move a change request from " + status + " to " + target);
    }
    this.status = target;
  }

  private void requireOpen() {
    if (!status.isOpen()) {
      throw new IllegalStateException("Change request is " + status);
    }
  }

  /** Identifiers and status only: the reason must never reach a log or an error message (N7). */
  @Override
  public String toString() {
    return "TherapistChangeRequest[id="
        + id
        + ", patientId="
        + patientId
        + ", status="
        + status
        + "]";
  }

  // --- accessors ---

  public UUID getId() {
    return id;
  }

  public UUID getPatientId() {
    return patientId;
  }

  public UUID getCurrentRelationshipId() {
    return currentRelationshipId;
  }

  /**
   * The patient's own words. Only ever called when serving the patient who wrote them; there is no
   * therapist- or admin-facing path that reads this.
   */
  public String getReason() {
    return reason;
  }

  public ChangeRequestStatus getStatus() {
    return status;
  }

  public UUID getMatchRunId() {
    return matchRunId;
  }

  public UUID getNewRelationshipId() {
    return newRelationshipId;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public Instant getResolvedAt() {
    return resolvedAt;
  }
}
