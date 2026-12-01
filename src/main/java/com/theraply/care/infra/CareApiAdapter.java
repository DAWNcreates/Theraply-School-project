package com.theraply.care.infra;

import com.theraply.care.CareAccessPolicy;
import com.theraply.care.CareApi;
import com.theraply.care.RelationshipStatus;
import com.theraply.care.SharingScope;
import com.theraply.care.application.CareRelationshipService;
import com.theraply.care.domain.CareRelationship;
import com.theraply.identity.ConsentType;
import com.theraply.identity.IdentityApi;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Serves the care module's public API, and with it the one authorization question every
 * patient-data endpoint has to ask.
 *
 * <p>It fails closed by construction: each check is a conjunction of positives (a row exists, it is
 * active, the scope is granted, the consent still stands), so a missing row, a null or an
 * unexpected state denies rather than allows (N13).
 */
@Service
class CareApiAdapter implements CareApi, CareAccessPolicy {

  private final CareRelationshipRepository relationships;
  private final CareRelationshipService care;
  private final IdentityApi identity;

  CareApiAdapter(
      CareRelationshipRepository relationships,
      CareRelationshipService care,
      IdentityApi identity) {
    this.relationships = relationships;
    this.care = care;
    this.identity = identity;
  }

  @Override
  @Transactional(readOnly = true)
  public boolean canAccess(UUID therapistId, UUID patientId, SharingScope scope) {
    if (therapistId == null || patientId == null || scope == null) {
      return false;
    }
    return relationships
        .findActiveBetween(patientId, therapistId)
        .map(relationship -> relationship.allows(scope) && sharingConsentStands(patientId))
        .orElse(false);
  }

  @Override
  @Transactional(readOnly = true)
  public boolean hasActiveRelationship(UUID therapistId, UUID patientId) {
    if (therapistId == null || patientId == null) {
      return false;
    }
    return relationships.findActiveBetween(patientId, therapistId).isPresent();
  }

  @Override
  @Transactional(readOnly = true)
  public Set<SharingScope> grantedScopes(UUID therapistId, UUID patientId) {
    if (therapistId == null || patientId == null || !sharingConsentStands(patientId)) {
      return Set.of();
    }
    return relationships
        .findActiveBetween(patientId, therapistId)
        .map(CareRelationship::grantedScopes)
        .orElseGet(Set::of);
  }

  @Override
  @Transactional(readOnly = true)
  public Optional<Relationship> activeRelationshipOf(UUID patientId) {
    return relationships.findActiveByPatient(patientId).map(CareApiAdapter::toRelationship);
  }

  @Override
  @Transactional(readOnly = true)
  public List<Relationship> activePatientsOf(UUID therapistId) {
    return relationships
        .findByTherapistIdAndStatusOrderByStartedAtDesc(therapistId, RelationshipStatus.ACTIVE)
        .stream()
        .map(CareApiAdapter::toRelationship)
        .toList();
  }

  @Override
  @Transactional(readOnly = true)
  public int activePatientCount(UUID therapistId) {
    return relationships.countByTherapistIdAndStatus(therapistId, RelationshipStatus.ACTIVE);
  }

  @Override
  public Set<SharingScope> defaultScopes() {
    return care.defaultScopes();
  }

  @Override
  @Transactional
  public Relationship switchTherapist(
      UUID patientId, UUID newTherapistId, Set<SharingScope> scopes, String reasonCode) {
    return toRelationship(care.switchTherapist(patientId, newTherapistId, scopes, reasonCode));
  }

  /**
   * Scopes record what the patient agreed to share; the consent records that they agreed to a
   * therapist reading their records at all. Withdrawing the consent also clears the scopes, so this
   * is a second line of defence rather than the only one.
   */
  private boolean sharingConsentStands(UUID patientId) {
    return identity.hasActiveConsent(patientId, ConsentType.THERAPIST_DATA_ACCESS);
  }

  private static Relationship toRelationship(CareRelationship relationship) {
    return new Relationship(
        relationship.getId(),
        relationship.getPatientId(),
        relationship.getTherapistId(),
        relationship.getStatus(),
        relationship.grantedScopes(),
        relationship.getStartedAt(),
        relationship.getEndedAt());
  }
}
