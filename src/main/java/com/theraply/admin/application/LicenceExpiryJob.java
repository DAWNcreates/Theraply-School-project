package com.theraply.admin.application;

import com.theraply.admin.infra.VerificationCaseRepository;
import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.therapists.TherapistsApi;
import com.theraply.therapists.VerificationStatus;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Nightly licence check (section 5.16): flags licences expiring in 30 and 7 days, and removes from
 * discovery any therapist whose licence has run out.
 *
 * <p>Expiry is applied even if nobody acts on the warnings: an expired licence must never leave a
 * therapist bookable. Warnings become real notifications in Phase 5; for now they are logged and
 * audited.
 *
 * <p>TODO(phase-5): send the 30/7-day reminders through the notifications module.
 */
@Component
public class LicenceExpiryJob {

  private static final Logger log = LoggerFactory.getLogger(LicenceExpiryJob.class);

  /** How many days ahead a therapist is warned. */
  static final List<Integer> WARNING_DAYS = List.of(30, 7);

  /** What the job did, so it can be invoked and asserted on directly in tests. */
  public record Result(int expired, int warned) {}

  private final TherapistsApi therapists;
  private final VerificationCaseRepository cases;
  private final AuditService audit;
  private final Clock clock;

  LicenceExpiryJob(
      TherapistsApi therapists, VerificationCaseRepository cases, AuditService audit, Clock clock) {
    this.therapists = therapists;
    this.cases = cases;
    this.audit = audit;
    this.clock = clock;
  }

  /**
   * Runs nightly. Not yet guarded by a distributed lock because there is one instance; ShedLock
   * goes in when that changes (docs/BACKLOG.md).
   */
  @Scheduled(cron = "0 15 2 * * *", zone = "UTC")
  public void runNightly() {
    Result result = run();
    log.info("Licence expiry job finished expired={} warned={}", result.expired(), result.warned());
  }

  @Transactional
  public Result run() {
    Instant now = clock.instant();
    LocalDate today = LocalDate.ofInstant(now, ZoneOffset.UTC);

    int expired = 0;
    for (TherapistsApi.ExpiringLicence licence :
        therapists.licencesExpiringOnOrBefore(today.minusDays(1))) {
      therapists.applyVerificationDecision(licence.therapistId(), VerificationStatus.EXPIRED, now);
      cases.findVerifiedCase(licence.therapistId()).ifPresent(c -> c.expire(now));
      audit.record(
          new AuditEntry(
              "THERAPIST_LICENCE_EXPIRED",
              "THERAPIST_PROFILE",
              licence.therapistId().toString(),
              null,
              AuditOutcome.SUCCESS));
      expired++;
    }

    int warned = 0;
    for (Integer days : WARNING_DAYS) {
      LocalDate target = today.plusDays(days);
      for (TherapistsApi.ExpiringLicence licence : therapists.licencesExpiringOnOrBefore(target)) {
        if (!licence.expiresAt().isBefore(today)) {
          log.info("Licence expiring soon therapistId={} inDays={}", licence.therapistId(), days);
          warned++;
        }
      }
    }
    return new Result(expired, warned);
  }
}
