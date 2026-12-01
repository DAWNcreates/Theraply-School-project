package com.theraply.care.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.care.CareRelationshipEnded;
import com.theraply.care.CareRelationshipStarted;
import com.theraply.care.RelationshipStatus;
import com.theraply.care.SharingScope;
import com.theraply.care.SharingScopesChanged;
import com.theraply.care.domain.CareRelationship;
import com.theraply.care.infra.CareRelationshipRepository;
import com.theraply.identity.ConsentType;
import com.theraply.identity.ConsentWithdrawn;
import com.theraply.identity.IdentityApi;
import com.theraply.patients.PatientsApi;
import com.theraply.shared.error.NotFoundException;
import com.theraply.therapists.TherapistsApi;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.modulith.events.ApplicationModuleListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Starting, changing and ending care relationships (section 5.4).
 *
 * <p>Two rules drive everything here. A patient has at most one active therapist, enforced by a
 * partial unique index rather than a read-then-write check, because two concurrent requests would
 * both pass the check. And ending a relationship revokes access the instant the transaction
 * commits: nothing is deferred to a listener, because an asynchronous revocation is a window in
 * which a therapist can still read a patient's data.
 */
@Service
public class CareRelationshipService {

  private final CareRelationshipRepository relationships;
  private final TherapistsApi therapists;
  private final PatientsApi patients;
  private final IdentityApi identity;
  private final AuditService audit;
  private final ApplicationEventPublisher events;
  private final CareProperties properties;
  private final Clock clock;

  CareRelationshipService(
      CareRelationshipRepository relationships,
      TherapistsApi therapists,
      PatientsApi patients,
      IdentityApi identity,
      AuditService audit,
      ApplicationEventPublisher events,
      CareProperties properties,
      Clock clock) {
    this.relationships = relationships;
    this.therapists = therapists;
    this.patients = patients;
    this.identity = identity;
    this.audit = audit;
    this.events = events;
    this.properties = properties;
    this.clock = clock;
  }

  public Set<SharingScope> defaultScopes() {
    return properties.defaultScopes();
  }

  /**
   * Starts a relationship with the chosen therapist.
   *
   * @throws com.theraply.shared.error.ApiException 409 when the patient already has a therapist,
   *     422 when the therapist cannot take them or onboarding is unfinished
   */
  @Transactional
  public CareRelationship start(UUID patientId, UUID therapistId, Set<SharingScope> scopes) {
    requireSelectable(patientId, therapistId, scopes);

    CareRelationship relationship =
        new CareRelationship(patientId, therapistId, scopes, clock.instant());
    CareRelationship saved = persist(relationship);

    audit.record(
        new AuditEntry(
            "CARE_RELATIONSHIP_STARTED",
            "CARE_RELATIONSHIP",
            saved.getId().toString(),
            patientId,
            AuditOutcome.SUCCESS));
    events.publishEvent(
        new CareRelationshipStarted(
            saved.getId(), patientId, therapistId, saved.grantedScopes(), saved.getStartedAt()));
    return saved;
  }

  /**
   * Ends the current relationship and starts one with a new therapist, atomically. Either the
   * patient moves or nothing happens: a failure halfway would leave them with no therapist or,
   * worse, with two.
   */
  @Transactional
  public CareRelationship switchTherapist(
      UUID patientId, UUID newTherapistId, Set<SharingScope> scopes, String reasonCode) {
    relationships
        .findActiveByPatient(patientId)
        .ifPresent(current -> endInternal(current, patientId, reasonCode));

    // Hibernate orders inserts before updates within a flush, so without this the new ACTIVE row
    // would reach the one-active-per-patient index while the old row was still ACTIVE, and a
    // legitimate switch would fail as a conflict.
    relationships.flush();

    return start(patientId, newTherapistId, scopes);
  }

  /** Replaces what the patient shares. Revoking takes effect immediately. */
  @Transactional
  public CareRelationship replaceScopes(
      UUID relationshipId, UUID actorId, Set<SharingScope> scopes) {
    CareRelationship relationship = requireVisibleTo(relationshipId, actorId);
    if (!relationship.isActive()) {
      throw CareErrors.relationshipAlreadyEnded();
    }
    requireSharingConsent(relationship.getPatientId(), scopes);

    Instant now = clock.instant();
    Set<SharingScope> revoked = relationship.replaceScopes(scopes, now);

    audit.record(
        new AuditEntry(
            "CARE_SHARING_SCOPES_CHANGED",
            "CARE_RELATIONSHIP",
            relationship.getId().toString(),
            relationship.getPatientId(),
            AuditOutcome.SUCCESS));
    events.publishEvent(
        new SharingScopesChanged(
            relationship.getId(),
            relationship.getPatientId(),
            relationship.getTherapistId(),
            relationship.grantedScopes(),
            revoked,
            now));
    return relationship;
  }

  /** Ends a relationship. Either party may end it; an administrator may too. */
  @Transactional
  public CareRelationship end(UUID relationshipId, UUID actorId, String reasonCode) {
    CareRelationship relationship = requireVisibleTo(relationshipId, actorId);
    if (!relationship.isActive()) {
      throw CareErrors.relationshipAlreadyEnded();
    }
    endInternal(relationship, actorId, reasonCode);
    return relationship;
  }

  /**
   * Withdrawing the consent that covers therapist access stops the sharing at once (N4).
   *
   * <p>The relationship itself survives: the patient may still want to talk to their therapist and
   * keep their appointments. What stops is the therapist reading the patient's records.
   */
  @ApplicationModuleListener
  void onConsentWithdrawn(ConsentWithdrawn event) {
    if (event.type() != ConsentType.THERAPIST_DATA_ACCESS) {
      return;
    }
    relationships
        .findActiveByPatient(event.userId())
        .ifPresent(
            relationship -> {
              Instant now = clock.instant();
              Set<SharingScope> revoked = relationship.replaceScopes(Set.of(), now);
              relationships.save(relationship);
              audit.record(
                  new AuditEntry(
                      "CARE_SHARING_REVOKED_BY_CONSENT_WITHDRAWAL",
                      "CARE_RELATIONSHIP",
                      relationship.getId().toString(),
                      relationship.getPatientId(),
                      AuditOutcome.SUCCESS));
              events.publishEvent(
                  new SharingScopesChanged(
                      relationship.getId(),
                      relationship.getPatientId(),
                      relationship.getTherapistId(),
                      Set.of(),
                      revoked,
                      now));
            });
  }

  @Transactional(readOnly = true)
  public List<CareRelationship> historyOf(UUID patientId) {
    return relationships.findByPatientIdOrderByStartedAtDesc(patientId);
  }

  @Transactional(readOnly = true)
  public List<CareRelationship> caseloadOf(UUID therapistId) {
    return relationships.findByTherapistIdAndStatusOrderByStartedAtDesc(
        therapistId, RelationshipStatus.ACTIVE);
  }

  /** The relationship, or 404 if the caller is not a party to it — never 403 (IDOR). */
  @Transactional(readOnly = true)
  public CareRelationship requireVisibleTo(UUID relationshipId, UUID actorId) {
    return relationships
        .findById(relationshipId)
        .filter(relationship -> relationship.involves(actorId))
        .orElseThrow(NotFoundException::new);
  }

  /** Whether the therapist can take this patient on right now, capacity included. */
  @Transactional(readOnly = true)
  public boolean canAcceptPatients(UUID therapistId) {
    if (!therapists.isAvailableForPatients(therapistId)) {
      return false;
    }
    Integer limit =
        therapists
            .find(therapistId)
            .map(TherapistsApi.TherapistSummary::maxActivePatients)
            .orElse(null);
    return limit == null
        || relationships.countByTherapistIdAndStatus(therapistId, RelationshipStatus.ACTIVE)
            < limit;
  }

  private void endInternal(CareRelationship relationship, UUID actorId, String reasonCode) {
    Instant now = clock.instant();
    relationship.end(actorId, reasonCode, now);
    relationships.save(relationship);

    audit.record(
        new AuditEntry(
            "CARE_RELATIONSHIP_ENDED",
            "CARE_RELATIONSHIP",
            relationship.getId().toString(),
            relationship.getPatientId(),
            AuditOutcome.SUCCESS));
    events.publishEvent(
        new CareRelationshipEnded(
            relationship.getId(),
            relationship.getPatientId(),
            relationship.getTherapistId(),
            actorId,
            reasonCode,
            now));
  }

  private void requireSelectable(UUID patientId, UUID therapistId, Set<SharingScope> scopes) {
    if (!patients.hasCompletedOnboarding(patientId)) {
      throw CareErrors.onboardingIncomplete();
    }
    if (!canAcceptPatients(therapistId)) {
      throw CareErrors.therapistUnavailable();
    }
    requireSharingConsent(patientId, scopes);
  }

  private void requireSharingConsent(UUID patientId, Set<SharingScope> scopes) {
    if (scopes == null || scopes.isEmpty()) {
      return;
    }
    if (!identity.hasActiveConsent(patientId, ConsentType.THERAPIST_DATA_ACCESS)) {
      throw CareErrors.consentRequired(ConsentType.THERAPIST_DATA_ACCESS.name());
    }
  }

  /**
   * The index, not a prior read, decides who wins a race for the single active slot. A violation
   * here means another request got there first.
   */
  private CareRelationship persist(CareRelationship relationship) {
    try {
      return relationships.saveAndFlush(relationship);
    } catch (DataIntegrityViolationException e) {
      throw CareErrors.alreadyInCare();
    }
  }
}
