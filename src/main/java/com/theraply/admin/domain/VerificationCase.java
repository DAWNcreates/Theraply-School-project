package com.theraply.admin.domain;

import com.theraply.therapists.VerificationStatus;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToMany;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * One review of a therapist's licence and credentials (section 5.16). The case is the record of the
 * decision; the therapist profile carries the resulting status.
 *
 * <p>Reviewer notes are internal and must never be returned to the therapist or to patients.
 */
@Entity
@Table(name = "verification_case")
public class VerificationCase {

  @Id private UUID id;

  @Column(name = "therapist_id", nullable = false)
  private UUID therapistId;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private VerificationStatus status;

  @Column(name = "license_expires_at")
  private LocalDate licenseExpiresAt;

  @Column(name = "reviewer_id")
  private UUID reviewerId;

  @Column private String notes;

  /** Stable code for why a case was rejected, so the therapist gets a translatable reason. */
  @Column(name = "reason_code")
  private String reasonCode;

  @Column(name = "submitted_at", nullable = false)
  private Instant submittedAt;

  @Column(name = "decided_at")
  private Instant decidedAt;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @OneToMany(cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.EAGER)
  @JoinColumn(name = "case_id", nullable = false)
  private List<VerificationDocument> documents = new ArrayList<>();

  @Version private long version;

  protected VerificationCase() {}

  public VerificationCase(UUID therapistId, LocalDate licenseExpiresAt, Instant now) {
    this.id = UUID.randomUUID();
    this.therapistId = therapistId;
    this.licenseExpiresAt = licenseExpiresAt;
    this.status = VerificationStatus.PENDING;
    this.submittedAt = now;
    this.createdAt = now;
    this.updatedAt = now;
  }

  /**
   * Keeps the open case in step with the licence the therapist currently claims, so a reviewer
   * always decides on the latest evidence rather than on whatever was known when the case opened.
   */
  public void updateLicenceExpiry(LocalDate licenseExpiresAt, Instant now) {
    if (!status.isOpen()) {
      throw new IllegalStateException("A decided verification case cannot be amended");
    }
    this.licenseExpiresAt = licenseExpiresAt;
    this.updatedAt = now;
  }

  /** An administrator picks the case up. */
  public void startReview(UUID reviewerId, Instant now) {
    transitionTo(VerificationStatus.IN_REVIEW, now);
    this.reviewerId = reviewerId;
  }

  public void approve(UUID reviewerId, String notes, Instant now) {
    transitionTo(VerificationStatus.VERIFIED, now);
    this.reviewerId = reviewerId;
    this.notes = notes;
    this.decidedAt = now;
  }

  public void reject(UUID reviewerId, String reasonCode, String notes, Instant now) {
    transitionTo(VerificationStatus.REJECTED, now);
    this.reviewerId = reviewerId;
    this.reasonCode = reasonCode;
    this.notes = notes;
    this.decidedAt = now;
  }

  /** Set by the nightly job when the licence date has passed. */
  public void expire(Instant now) {
    transitionTo(VerificationStatus.EXPIRED, now);
    this.decidedAt = now;
  }

  public void suspend(UUID reviewerId, String reasonCode, Instant now) {
    transitionTo(VerificationStatus.SUSPENDED, now);
    this.reviewerId = reviewerId;
    this.reasonCode = reasonCode;
    this.decidedAt = now;
  }

  public void addDocument(VerificationDocument document) {
    documents.add(document);
    this.updatedAt = document.getUploadedAt();
  }

  private void transitionTo(VerificationStatus target, Instant now) {
    if (!status.canTransitionTo(target)) {
      throw new IllegalStateException(
          "Cannot move a verification case from " + status + " to " + target);
    }
    this.status = target;
    this.updatedAt = now;
  }

  public UUID getId() {
    return id;
  }

  public UUID getTherapistId() {
    return therapistId;
  }

  public VerificationStatus getStatus() {
    return status;
  }

  public LocalDate getLicenseExpiresAt() {
    return licenseExpiresAt;
  }

  public UUID getReviewerId() {
    return reviewerId;
  }

  public String getNotes() {
    return notes;
  }

  public String getReasonCode() {
    return reasonCode;
  }

  public Instant getSubmittedAt() {
    return submittedAt;
  }

  public Instant getDecidedAt() {
    return decidedAt;
  }

  public List<VerificationDocument> getDocuments() {
    return List.copyOf(documents);
  }
}
