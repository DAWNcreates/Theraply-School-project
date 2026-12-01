package com.theraply.admin.application;

import com.theraply.admin.domain.VerificationCase;
import com.theraply.admin.infra.VerificationCaseRepository;
import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.identity.UserRegistered;
import com.theraply.shared.error.BusinessRuleException;
import com.theraply.shared.error.NotFoundException;
import com.theraply.shared.security.Role;
import com.theraply.therapists.CredentialsChanged;
import com.theraply.therapists.TherapistsApi;
import com.theraply.therapists.VerificationStatus;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.modulith.events.ApplicationModuleListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Therapist licence verification (section 5.16). A case opens when a therapist registers and
 * whenever they change their credentials; an administrator reviews it, and the decision is pushed
 * to the therapists module, which owns discoverability.
 */
@Service
public class VerificationService {

  private final VerificationCaseRepository cases;
  private final TherapistsApi therapists;
  private final com.theraply.identity.IdentityApi identity;
  private final AuditService audit;
  private final Clock clock;

  VerificationService(
      VerificationCaseRepository cases,
      TherapistsApi therapists,
      com.theraply.identity.IdentityApi identity,
      AuditService audit,
      Clock clock) {
    this.cases = cases;
    this.therapists = therapists;
    this.identity = identity;
    this.audit = audit;
    this.clock = clock;
  }

  /** A new therapist account needs reviewing before it can be shown to anyone. */
  @ApplicationModuleListener
  void onUserRegistered(UserRegistered event) {
    if (event.role() == Role.THERAPIST) {
      openCase(event.userId(), null);
    }
  }

  /** Changed credentials invalidate any earlier decision. */
  @ApplicationModuleListener
  void onCredentialsChanged(CredentialsChanged event) {
    openCase(event.therapistId(), event.licenseExpiresAt());
  }

  /**
   * Idempotent: a therapist never has two open cases (also enforced by a partial unique index). An
   * existing open case is refreshed with the licence date rather than duplicated, because the case
   * is opened at registration, before the therapist has entered any licence details.
   */
  @Transactional
  public VerificationCase openCase(UUID therapistId, LocalDate licenseExpiresAt) {
    Instant now = clock.instant();
    return cases
        .findOpenCase(therapistId)
        .map(
            existing -> {
              if (licenseExpiresAt != null) {
                existing.updateLicenceExpiry(licenseExpiresAt, now);
              }
              return existing;
            })
        .orElseGet(() -> cases.save(new VerificationCase(therapistId, licenseExpiresAt, now)));
  }

  /** The queue, optionally narrowed to one therapist so an administrator can look a case up. */
  @Transactional(readOnly = true)
  public Page<VerificationCase> listByStatus(
      VerificationStatus status, UUID therapistId, Pageable pageable) {
    return therapistId == null
        ? cases.findByStatus(status, pageable)
        : cases.findByStatusAndTherapistId(status, therapistId, pageable);
  }

  @Transactional(readOnly = true)
  public VerificationCase require(UUID caseId) {
    return cases.findById(caseId).orElseThrow(NotFoundException::new);
  }

  @Transactional(readOnly = true)
  public List<VerificationCase> historyOf(UUID therapistId) {
    return cases.findByTherapistIdOrderBySubmittedAtDesc(therapistId);
  }

  @Transactional
  public VerificationCase startReview(UUID caseId, UUID reviewerId) {
    VerificationCase verificationCase = require(caseId);
    apply(() -> verificationCase.startReview(reviewerId, clock.instant()), verificationCase);
    therapists.applyVerificationDecision(
        verificationCase.getTherapistId(), VerificationStatus.IN_REVIEW, clock.instant());
    record(verificationCase, "THERAPIST_VERIFICATION_REVIEW_STARTED");
    return verificationCase;
  }

  /**
   * Approves the therapist. A licence that has already expired cannot be approved: it would be
   * immediately undone by the nightly job and would briefly make an unlicensed therapist bookable.
   */
  @Transactional
  public VerificationCase approve(UUID caseId, UUID reviewerId, String notes) {
    Instant now = clock.instant();
    VerificationCase verificationCase = require(caseId);

    LocalDate expiry = verificationCase.getLicenseExpiresAt();
    LocalDate today = LocalDate.ofInstant(now, java.time.ZoneOffset.UTC);
    if (expiry == null || expiry.isBefore(today)) {
      throw new BusinessRuleException(
          "licence-not-current", Map.of("licenseExpiresAt", String.valueOf(expiry)));
    }

    apply(() -> verificationCase.approve(reviewerId, notes, now), verificationCase);
    therapists.applyVerificationDecision(
        verificationCase.getTherapistId(), VerificationStatus.VERIFIED, now);
    // Until now the account was PENDING: able to sign in and complete a profile, not to act.
    identity.activateVerifiedTherapist(verificationCase.getTherapistId());
    record(verificationCase, "THERAPIST_VERIFICATION_APPROVED");
    return verificationCase;
  }

  @Transactional
  public VerificationCase reject(UUID caseId, UUID reviewerId, String reasonCode, String notes) {
    Instant now = clock.instant();
    VerificationCase verificationCase = require(caseId);
    apply(() -> verificationCase.reject(reviewerId, reasonCode, notes, now), verificationCase);
    therapists.applyVerificationDecision(
        verificationCase.getTherapistId(), VerificationStatus.REJECTED, now);
    record(verificationCase, "THERAPIST_VERIFICATION_REJECTED");
    return verificationCase;
  }

  @Transactional
  public VerificationCase suspend(UUID caseId, UUID reviewerId, String reasonCode) {
    Instant now = clock.instant();
    VerificationCase verificationCase = require(caseId);
    apply(() -> verificationCase.suspend(reviewerId, reasonCode, now), verificationCase);
    therapists.applyVerificationDecision(
        verificationCase.getTherapistId(), VerificationStatus.SUSPENDED, now);
    record(verificationCase, "THERAPIST_VERIFICATION_SUSPENDED");
    return verificationCase;
  }

  /** Turns an illegal state-machine transition into a 422 instead of a 500. */
  private void apply(Runnable transition, VerificationCase verificationCase) {
    try {
      transition.run();
    } catch (IllegalStateException e) {
      throw new BusinessRuleException(
          "invalid-verification-transition", Map.of("status", verificationCase.getStatus().name()));
    }
  }

  private void record(VerificationCase verificationCase, String action) {
    audit.record(
        new AuditEntry(
            action,
            "VERIFICATION_CASE",
            verificationCase.getId().toString(),
            null,
            AuditOutcome.SUCCESS));
  }
}
