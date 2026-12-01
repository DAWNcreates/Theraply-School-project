package com.theraply.admin.application;

import com.theraply.admin.ModerationWarningIssued;
import com.theraply.admin.domain.ModerationCase;
import com.theraply.admin.domain.ModerationCaseEvent;
import com.theraply.admin.domain.ModerationReport;
import com.theraply.admin.infra.ModerationCaseEventRepository;
import com.theraply.admin.infra.ModerationCaseRepository;
import com.theraply.admin.infra.ModerationReportRepository;
import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.content.ContentApi;
import com.theraply.identity.IdentityApi;
import com.theraply.messaging.MessagingApi;
import com.theraply.shared.error.BusinessRuleException;
import com.theraply.shared.error.NotFoundException;
import com.theraply.therapists.TherapistsApi;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Reports and moderation cases (section 5.16).
 *
 * <p>The central rule is about what an administrator can see. Reported message content is copied
 * into the case at report time, encrypted, and it is the only message text an administrator can
 * ever read. Reading it is a separate action that requires a stated reason, which is written to the
 * case timeline and the audit log. Listing and opening cases shows metadata only.
 */
@Service
public class ModerationService {

  /** What a moderator reads when they ask for the content, with why they asked on record. */
  public record ContentView(String snapshot, String reportDetails) {

    @Override
    public String toString() {
      return "ContentView[]";
    }
  }

  private final ModerationReportRepository reports;
  private final ModerationCaseRepository cases;
  private final ModerationCaseEventRepository timeline;
  private final MessagingApi messaging;
  private final IdentityApi identity;
  private final TherapistsApi therapists;
  private final ContentApi content;
  private final AuditService audit;
  private final ApplicationEventPublisher events;
  private final Clock clock;

  ModerationService(
      ModerationReportRepository reports,
      ModerationCaseRepository cases,
      ModerationCaseEventRepository timeline,
      MessagingApi messaging,
      IdentityApi identity,
      TherapistsApi therapists,
      ContentApi content,
      AuditService audit,
      ApplicationEventPublisher events,
      Clock clock) {
    this.reports = reports;
    this.cases = cases;
    this.timeline = timeline;
    this.messaging = messaging;
    this.identity = identity;
    this.therapists = therapists;
    this.content = content;
    this.audit = audit;
    this.events = events;
    this.clock = clock;
  }

  /**
   * Files a report and opens its case.
   *
   * <p>A message can only be reported by one of the two people in its conversation, and 404 rather
   * than 403 otherwise: a report endpoint that confirmed a message id existed would be a way to
   * probe other people's conversations.
   */
  @Transactional
  public ModerationCase report(
      UUID reporterId,
      ModerationReport.TargetType targetType,
      UUID targetId,
      String reasonCode,
      String details) {

    Instant now = clock.instant();
    UUID subject = null;
    String snapshot = null;

    switch (targetType) {
      case MESSAGE -> {
        if (!messaging.isParticipant(targetId, reporterId)) {
          throw new NotFoundException();
        }
        MessagingApi.MessageContent message =
            messaging.messageContent(targetId).orElseThrow(NotFoundException::new);
        subject = message.senderId();
        // Frozen now: later edits or deletion cannot change what the moderator sees.
        snapshot = message.body();
      }
      case USER -> {
        identity.findAccount(targetId).orElseThrow(NotFoundException::new);
        subject = targetId;
      }
      case REVIEW, CONTENT -> {
        // Subject resolved if and when the moderator acts on it.
      }
    }

    ModerationReport report =
        reports.save(
            new ModerationReport(reporterId, targetType, targetId, reasonCode, details, now));
    report.moveIntoCase();
    ModerationCase opened = cases.save(new ModerationCase(report.getId(), subject, snapshot, now));
    timeline.save(new ModerationCaseEvent(opened.getId(), reporterId, "REPORTED", null, now));

    audit.record(
        new AuditEntry(
            "MODERATION_REPORT_FILED",
            "MODERATION_CASE",
            opened.getId().toString(),
            null,
            AuditOutcome.SUCCESS));
    return opened;
  }

  @Transactional(readOnly = true)
  public Page<ModerationCase> queue(ModerationCase.Status status, Pageable pageable) {
    return cases.findByStatusOrderByCreatedAtAsc(
        status == null ? ModerationCase.Status.OPEN : status, pageable);
  }

  @Transactional(readOnly = true)
  public ModerationCase require(UUID caseId) {
    return cases.findById(caseId).orElseThrow(NotFoundException::new);
  }

  @Transactional(readOnly = true)
  public ModerationReport reportOf(ModerationCase moderationCase) {
    return reports.findById(moderationCase.getReportId()).orElseThrow(NotFoundException::new);
  }

  @Transactional(readOnly = true)
  public List<ModerationCaseEvent> timelineOf(UUID caseId) {
    require(caseId);
    return timeline.findByCaseIdOrderByCreatedAtAsc(caseId);
  }

  @Transactional
  public ModerationCase assign(UUID caseId, UUID moderatorId) {
    ModerationCase moderationCase = require(caseId);
    guard(() -> moderationCase.assign(moderatorId));
    timeline.save(new ModerationCaseEvent(caseId, moderatorId, "ASSIGNED", null, clock.instant()));
    return cases.save(moderationCase);
  }

  /**
   * Shows the reported content — the only way an administrator can read what one person wrote to
   * another.
   *
   * @param reason why the moderator needs to see it; recorded on the timeline and audited
   */
  @Transactional
  public ContentView viewContent(UUID caseId, UUID moderatorId, String reason) {
    ModerationCase moderationCase = require(caseId);
    ModerationReport report = reportOf(moderationCase);

    timeline.save(
        new ModerationCaseEvent(caseId, moderatorId, "CONTENT_VIEWED", reason, clock.instant()));
    audit.record(
        new AuditEntry(
            "MODERATION_CONTENT_VIEWED",
            "MODERATION_CASE",
            caseId.toString(),
            null,
            AuditOutcome.SUCCESS));
    return new ContentView(moderationCase.getSnapshot(), report.getDetails());
  }

  /**
   * Resolves a case with an action and carries the action out.
   *
   * @throws com.theraply.shared.error.ApiException 422 when the action does not apply to what was
   *     reported — hiding a user, or suspending someone the case never identified
   */
  @Transactional
  public ModerationCase resolve(
      UUID caseId, UUID moderatorId, ModerationCase.Action action, String note, UUID incidentId) {

    ModerationCase moderationCase = require(caseId);
    // Checked before anything is carried out: resolving a closed case must not suspend someone a
    // second time on its way to failing.
    if (moderationCase.getStatus() != ModerationCase.Status.OPEN) {
      throw new BusinessRuleException("moderation-case-closed");
    }
    ModerationReport report = reportOf(moderationCase);
    Instant now = clock.instant();

    switch (action) {
      case DISMISS -> {
        // Nothing to carry out.
      }
      case WARN ->
          events.publishEvent(
              new ModerationWarningIssued(requireSubject(moderationCase), caseId, now));
      case HIDE -> hide(report);
      case SUSPEND -> identity.suspendAccount(requireSubject(moderationCase));
    }

    if (incidentId != null) {
      moderationCase.linkIncident(incidentId);
    }
    guard(() -> moderationCase.resolve(action, now));
    report.close();
    reports.save(report);
    timeline.save(new ModerationCaseEvent(caseId, moderatorId, "RESOLVED_" + action, note, now));

    audit.record(
        new AuditEntry(
            "MODERATION_CASE_" + action.name(),
            "MODERATION_CASE",
            caseId.toString(),
            null,
            AuditOutcome.SUCCESS));
    return cases.save(moderationCase);
  }

  private void hide(ModerationReport report) {
    switch (report.getTargetType()) {
      case REVIEW -> therapists.hideReview(report.getTargetId(), "MODERATION");
      case CONTENT -> content.hide(report.getTargetId());
      // A message is not taken down: human-to-human contact is never withheld after the fact
      // either. The remedy for an abusive message is a warning or a suspension.
      case MESSAGE, USER -> throw notApplicable("HIDE", report.getTargetType());
    }
  }

  private UUID requireSubject(ModerationCase moderationCase) {
    if (moderationCase.getSubjectUserId() == null) {
      throw new BusinessRuleException("moderation-action-not-applicable");
    }
    return moderationCase.getSubjectUserId();
  }

  private static BusinessRuleException notApplicable(
      String action, ModerationReport.TargetType target) {
    return new BusinessRuleException(
        "moderation-action-not-applicable", Map.of("action", action, "target", target.name()));
  }

  private static void guard(Runnable transition) {
    try {
      transition.run();
    } catch (IllegalStateException e) {
      throw new BusinessRuleException("moderation-case-closed");
    }
  }
}
