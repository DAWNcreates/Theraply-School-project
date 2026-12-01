package com.theraply.matching.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.care.CareApi;
import com.theraply.care.SharingScope;
import com.theraply.matching.domain.MatchRecord;
import com.theraply.matching.domain.TherapistChangeRequest;
import com.theraply.matching.infra.ChangeRequestRepository;
import com.theraply.shared.error.BusinessRuleException;
import com.theraply.shared.error.NotFoundException;
import java.time.Clock;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Changing therapist (section 5.5).
 *
 * <p>The flow is: say you want to move (optionally saying why, privately), look at fresh
 * recommendations, pick someone. The pick is the delicate part — it ends one relationship and
 * starts another — so it happens in a single transaction. A patient must never end up between
 * therapists because the second half failed.
 */
@Service
public class ChangeRequestService {

  /** A change request together with the recommendations it produced. */
  public record ChangeRequestWithRun(TherapistChangeRequest request, MatchRecord.Run run) {}

  private final ChangeRequestRepository requests;
  private final MatchingService matching;
  private final CareApi care;
  private final AuditService audit;
  private final Clock clock;

  ChangeRequestService(
      ChangeRequestRepository requests,
      MatchingService matching,
      CareApi care,
      AuditService audit,
      Clock clock) {
    this.requests = requests;
    this.matching = matching;
    this.care = care;
    this.audit = audit;
    this.clock = clock;
  }

  /**
   * Opens a change request and runs matching with the patient's updated preferences.
   *
   * <p>Re-opening while one is already open updates it rather than failing: a patient revising what
   * they are looking for is the normal case, not an error, and only one request can be open at a
   * time anyway (unique index).
   */
  @Transactional
  public ChangeRequestWithRun open(
      UUID patientId, String reason, MatchingService.Overrides overrides) {

    UUID currentRelationshipId =
        care.activeRelationshipOf(patientId).map(CareApi.Relationship::relationshipId).orElse(null);

    TherapistChangeRequest request =
        requests
            .findOpenByPatient(patientId)
            .map(
                existing -> {
                  existing.updateReason(reason);
                  return existing;
                })
            .orElseGet(
                () ->
                    requests.save(
                        new TherapistChangeRequest(
                            patientId, currentRelationshipId, reason, clock.instant())));

    MatchRecord.Run run = matching.run(patientId, overrides);
    request.attachRun(run.runId());
    requests.save(request);

    // The reason is never in the audit record: audit stores identifiers, never content (N7).
    audit.record(
        new AuditEntry(
            "THERAPIST_CHANGE_REQUESTED",
            "CHANGE_REQUEST",
            request.getId().toString(),
            patientId,
            AuditOutcome.SUCCESS));

    return new ChangeRequestWithRun(request, run);
  }

  /**
   * Chooses the new therapist: the old relationship ends and the new one starts in one transaction
   * (section 5.5).
   */
  @Transactional
  public CareApi.Relationship select(
      UUID requestId, UUID patientId, UUID therapistId, Set<SharingScope> scopes) {

    TherapistChangeRequest request = require(requestId, patientId);
    if (!request.getStatus().isOpen()) {
      throw new BusinessRuleException("change-request-not-open");
    }

    Set<SharingScope> effectiveScopes = scopes == null ? care.defaultScopes() : scopes;
    CareApi.Relationship relationship =
        care.switchTherapist(patientId, therapistId, effectiveScopes, "THERAPIST_CHANGED");

    request.resolve(relationship.relationshipId(), clock.instant());
    requests.save(request);

    audit.record(
        new AuditEntry(
            "THERAPIST_CHANGE_COMPLETED",
            "CHANGE_REQUEST",
            request.getId().toString(),
            patientId,
            AuditOutcome.SUCCESS));
    return relationship;
  }

  @Transactional
  public TherapistChangeRequest cancel(UUID requestId, UUID patientId) {
    TherapistChangeRequest request = require(requestId, patientId);
    if (!request.getStatus().isOpen()) {
      throw new BusinessRuleException("change-request-not-open");
    }
    request.cancel(clock.instant());
    requests.save(request);

    audit.record(
        new AuditEntry(
            "THERAPIST_CHANGE_CANCELLED",
            "CHANGE_REQUEST",
            request.getId().toString(),
            patientId,
            AuditOutcome.SUCCESS));
    return request;
  }

  @Transactional(readOnly = true)
  public List<TherapistChangeRequest> historyOf(UUID patientId) {
    return requests.findByPatientIdOrderByCreatedAtDesc(patientId);
  }

  @Transactional(readOnly = true)
  public Optional<TherapistChangeRequest> openRequestOf(UUID patientId) {
    return requests.findOpenByPatient(patientId);
  }

  /** 404 rather than 403 when the request belongs to another patient (IDOR). */
  @Transactional(readOnly = true)
  public TherapistChangeRequest require(UUID requestId, UUID patientId) {
    return requests
        .findById(requestId)
        .filter(request -> request.getPatientId().equals(patientId))
        .orElseThrow(NotFoundException::new);
  }
}
