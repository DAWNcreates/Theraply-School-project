package com.theraply.identity.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.identity.ConsentGranted;
import com.theraply.identity.ConsentType;
import com.theraply.identity.ConsentWithdrawn;
import com.theraply.identity.domain.Consent;
import com.theraply.identity.infra.ConsentRepository;
import com.theraply.identity.infra.IdentityProperties;
import com.theraply.identity.infra.UserRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Grants and withdrawals (N4). Every change is audited (N6) and publishes an event so that other
 * modules can stop processing and purge derived data.
 */
@Service
public class ConsentService {

  private final ConsentRepository consents;
  private final UserRepository users;
  private final IdentityProperties properties;
  private final ApplicationEventPublisher events;
  private final AuditService audit;
  private final Clock clock;

  ConsentService(
      ConsentRepository consents,
      UserRepository users,
      IdentityProperties properties,
      ApplicationEventPublisher events,
      AuditService audit,
      Clock clock) {
    this.consents = consents;
    this.users = users;
    this.properties = properties;
    this.events = events;
    this.audit = audit;
    this.clock = clock;
  }

  /** The version of the document currently in force for a type. */
  public String currentVersion(ConsentType type) {
    return switch (type) {
      case TERMS -> properties.termsVersion();
      case PRIVACY -> properties.privacyVersion();
      // Optional consents are not versioned documents; they track the privacy notice.
      case AI_PROCESSING, THERAPIST_DATA_ACCESS, JOURNAL_SHARING -> properties.privacyVersion();
    };
  }

  @Transactional(readOnly = true)
  public List<Consent> history(UUID userId) {
    return consents.findByUserIdOrderByGrantedAtDesc(userId);
  }

  @Transactional(readOnly = true)
  public boolean hasActiveConsent(UUID userId, ConsentType type) {
    return consents.existsByUserIdAndTypeAndWithdrawnAtIsNull(userId, type);
  }

  /** Idempotent: granting an already-active consent of the same version changes nothing. */
  @Transactional
  public Consent grant(UUID userId, ConsentType type) {
    Instant now = clock.instant();
    String version = currentVersion(type);

    Consent existing = consents.findByUserIdAndTypeAndWithdrawnAtIsNull(userId, type).orElse(null);
    if (existing != null) {
      if (existing.getVersion().equals(version)) {
        return existing;
      }
      // A new document version supersedes the old grant; keep both rows for the audit trail.
      existing.withdraw(now);
    }

    Consent granted = consents.save(new Consent(userId, type, version, now));
    audit.record(
        new AuditEntry("CONSENT_GRANTED", "CONSENT", type.name(), userId, AuditOutcome.SUCCESS));
    events.publishEvent(new ConsentGranted(userId, type, version, now));

    // Required consents complete: the account may leave PENDING.
    if (type.isRequiredForActivation() && hasAllRequiredConsents(userId)) {
      users.findById(userId).ifPresent(user -> user.activateAfterConsents(now));
    }
    return granted;
  }

  @Transactional
  public void withdraw(UUID userId, ConsentType type) {
    if (!type.isWithdrawable()) {
      audit.record(
          new AuditEntry("CONSENT_WITHDRAWN", "CONSENT", type.name(), userId, AuditOutcome.DENIED));
      throw IdentityErrors.consentNotWithdrawable(type.name());
    }
    Instant now = clock.instant();
    consents
        .findByUserIdAndTypeAndWithdrawnAtIsNull(userId, type)
        .ifPresent(
            consent -> {
              consent.withdraw(now);
              audit.record(
                  new AuditEntry(
                      "CONSENT_WITHDRAWN", "CONSENT", type.name(), userId, AuditOutcome.SUCCESS));
              events.publishEvent(new ConsentWithdrawn(userId, type, consent.getVersion(), now));
            });
  }

  private boolean hasAllRequiredConsents(UUID userId) {
    for (ConsentType type : ConsentType.values()) {
      if (type.isRequiredForActivation()
          && !consents.existsByUserIdAndTypeAndWithdrawnAtIsNull(userId, type)) {
        return false;
      }
    }
    return true;
  }
}
