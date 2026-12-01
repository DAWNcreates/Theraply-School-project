package com.theraply.care.domain;

import com.theraply.care.RelationshipStatus;
import com.theraply.care.SharingScope;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.MapKeyColumn;
import jakarta.persistence.MapKeyEnumerated;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.EnumMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * A patient working with a therapist, and what they agreed to share (section 5.4).
 *
 * <p>This aggregate is the only thing standing between a therapist and a patient's data, so the
 * rules it enforces are deliberately blunt: access requires an ACTIVE status <em>and</em> an
 * explicitly granted scope. A scope is stored with its answer rather than by presence, so "the
 * patient said no" is distinguishable from "the patient was never asked" — which matters when a new
 * scope is added later and every existing relationship suddenly lacks it.
 */
@Entity
@Table(name = "care_relationship")
public class CareRelationship {

  @Id private UUID id;

  @Column(name = "patient_id", nullable = false, updatable = false)
  private UUID patientId;

  @Column(name = "therapist_id", nullable = false, updatable = false)
  private UUID therapistId;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private RelationshipStatus status = RelationshipStatus.ACTIVE;

  @Column(name = "started_at", nullable = false)
  private Instant startedAt;

  @Column(name = "ended_at")
  private Instant endedAt;

  @Column(name = "ended_by")
  private UUID endedBy;

  @Column(name = "end_reason_code")
  private String endReasonCode;

  @ElementCollection(fetch = FetchType.EAGER)
  @CollectionTable(name = "care_sharing_scope", joinColumns = @JoinColumn(name = "relationship_id"))
  @MapKeyColumn(name = "scope")
  @MapKeyEnumerated(EnumType.STRING)
  @Column(name = "granted", nullable = false)
  private Map<SharingScope, Boolean> scopes = new EnumMap<>(SharingScope.class);

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected CareRelationship() {}

  public CareRelationship(
      UUID patientId, UUID therapistId, Set<SharingScope> grantedScopes, Instant now) {
    this.id = UUID.randomUUID();
    this.patientId = patientId;
    this.therapistId = therapistId;
    this.status = RelationshipStatus.ACTIVE;
    this.startedAt = now;
    this.createdAt = now;
    this.updatedAt = now;
    applyScopes(grantedScopes);
  }

  /**
   * Replaces the answers to every scope. Scopes not named are recorded as refused, so revoking is
   * simply sending a smaller set.
   *
   * @return the scopes that were granted before and are not granted now
   */
  public Set<SharingScope> replaceScopes(Set<SharingScope> grantedScopes, Instant now) {
    Set<SharingScope> before = grantedScopes();
    applyScopes(grantedScopes);
    this.updatedAt = now;

    Set<SharingScope> revoked = new LinkedHashSet<>(before);
    revoked.removeAll(grantedScopes());
    return revoked;
  }

  /**
   * Ends the relationship. The therapist loses access the moment this commits.
   *
   * @throws IllegalStateException when the relationship has already ended
   */
  public void end(UUID endedBy, String reasonCode, Instant now) {
    if (!status.canTransitionTo(RelationshipStatus.ENDED)) {
      throw new IllegalStateException("Cannot end a relationship that is " + status);
    }
    this.status = RelationshipStatus.ENDED;
    this.endedAt = now;
    this.endedBy = endedBy;
    this.endReasonCode = reasonCode;
    this.updatedAt = now;
  }

  /** The one question that matters: may this therapist see this kind of data right now? */
  public boolean allows(SharingScope scope) {
    return status.grantsAccess() && Boolean.TRUE.equals(scopes.get(scope));
  }

  public boolean isActive() {
    return status.grantsAccess();
  }

  public boolean involves(UUID userId) {
    return patientId.equals(userId) || therapistId.equals(userId);
  }

  private void applyScopes(Set<SharingScope> grantedScopes) {
    Set<SharingScope> granted = grantedScopes == null ? Set.of() : grantedScopes;
    for (SharingScope scope : SharingScope.values()) {
      scopes.put(scope, granted.contains(scope));
    }
  }

  // --- accessors ---

  public UUID getId() {
    return id;
  }

  public UUID getPatientId() {
    return patientId;
  }

  public UUID getTherapistId() {
    return therapistId;
  }

  public RelationshipStatus getStatus() {
    return status;
  }

  public Instant getStartedAt() {
    return startedAt;
  }

  public Instant getEndedAt() {
    return endedAt;
  }

  public UUID getEndedBy() {
    return endedBy;
  }

  public String getEndReasonCode() {
    return endReasonCode;
  }

  /** Only the scopes answered "yes"; the refusals stay inside the aggregate. */
  public Set<SharingScope> grantedScopes() {
    Set<SharingScope> granted = new LinkedHashSet<>();
    for (SharingScope scope : SharingScope.values()) {
      if (Boolean.TRUE.equals(scopes.get(scope))) {
        granted.add(scope);
      }
    }
    return granted;
  }
}
