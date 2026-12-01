package com.theraply.admin.api;

import com.theraply.admin.application.ModerationService;
import com.theraply.admin.domain.ModerationCase;
import com.theraply.admin.domain.ModerationCaseEvent;
import com.theraply.admin.domain.ModerationReport;
import com.theraply.shared.ratelimit.RateLimited;
import com.theraply.shared.security.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Reporting and moderation (section 5.16).
 *
 * <p>Case listings and case details carry metadata only. The reported content is behind its own
 * endpoint that requires a reason — which is recorded on the case and in the audit log — so reading
 * what someone wrote is always a deliberate, attributable act and never a side effect of browsing
 * the queue.
 */
@RestController
@RequestMapping("/api/v1")
@Validated
@Tag(name = "Moderation")
class ModerationController {

  record ReportRequest(
      @NotNull ModerationReport.TargetType targetType,
      @NotNull UUID targetId,
      @NotBlank @Pattern(regexp = "[A-Z_]{1,40}", message = "must be an uppercase code")
          String reasonCode,
      @Size(max = 2000) String details) {

    @Override
    public String toString() {
      return "ReportRequest[targetType=" + targetType + "]";
    }
  }

  record ReportReceipt(UUID caseId, Instant receivedAt) {}

  @Schema(description = "A case as the queue shows it: no content.")
  record CaseSummary(
      UUID caseId,
      ModerationReport.TargetType targetType,
      UUID targetId,
      String reasonCode,
      UUID subjectUserId,
      UUID assigneeId,
      ModerationCase.Status status,
      ModerationCase.Action action,
      boolean hasContentSnapshot,
      UUID incidentId,
      Instant createdAt,
      Instant resolvedAt) {}

  record TimelineEntry(UUID actorId, String kind, Instant at) {}

  record ViewContentRequest(@NotBlank @Size(min = 10, max = 500) String reason) {}

  @Schema(
      description = "The reported content. Every retrieval is on the case timeline and audited.")
  record ContentResponse(String snapshot, String reportDetails) {

    @Override
    public String toString() {
      return "ContentResponse[]";
    }
  }

  record ResolveRequest(
      @NotNull ModerationCase.Action action, @Size(max = 2000) String note, UUID incidentId) {}

  record CasePage(List<CaseSummary> content, long totalElements) {}

  private final ModerationService moderation;

  ModerationController(ModerationService moderation) {
    this.moderation = moderation;
  }

  @PostMapping("/reports")
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("isAuthenticated()")
  @RateLimited(value = "reports", scope = RateLimited.Scope.USER)
  @Operation(
      summary = "Report a user, message, review or content item",
      description = "A message can only be reported by someone in its conversation.")
  ReportReceipt report(@Valid @RequestBody ReportRequest request) {
    ModerationCase opened =
        moderation.report(
            CurrentUser.require().id(),
            request.targetType(),
            request.targetId(),
            request.reasonCode(),
            request.details());
    return new ReportReceipt(opened.getId(), opened.getCreatedAt());
  }

  @GetMapping("/admin/moderation/cases")
  @PreAuthorize("hasRole('ADMIN')")
  @Operation(summary = "The moderation queue, oldest first")
  CasePage queue(
      @RequestParam(required = false) ModerationCase.Status status,
      @RequestParam(defaultValue = "0") @Min(0) int page,
      @RequestParam(defaultValue = "50") @Min(1) @Max(200) int size) {
    var found = moderation.queue(status, PageRequest.of(page, size));
    return new CasePage(
        found.getContent().stream().map(this::summarise).toList(), found.getTotalElements());
  }

  @GetMapping("/admin/moderation/cases/{caseId}")
  @PreAuthorize("hasRole('ADMIN')")
  @Operation(summary = "One case, without its content")
  CaseSummary one(@PathVariable UUID caseId) {
    return summarise(moderation.require(caseId));
  }

  @GetMapping("/admin/moderation/cases/{caseId}/timeline")
  @PreAuthorize("hasRole('ADMIN')")
  @Operation(summary = "Who did what to the case, and when")
  List<TimelineEntry> timeline(@PathVariable UUID caseId) {
    return moderation.timelineOf(caseId).stream()
        .map(
            (ModerationCaseEvent e) ->
                new TimelineEntry(e.getActorId(), e.getKind(), e.getCreatedAt()))
        .toList();
  }

  @PostMapping("/admin/moderation/cases/{caseId}/assign")
  @PreAuthorize("hasRole('ADMIN')")
  @Operation(summary = "Take the case")
  CaseSummary assign(@PathVariable UUID caseId) {
    return summarise(moderation.assign(caseId, CurrentUser.require().id()));
  }

  @PostMapping("/admin/moderation/cases/{caseId}/content")
  @PreAuthorize("hasRole('ADMIN')")
  @Operation(
      summary = "Read the reported content",
      description =
          "The only way an administrator can read what one person wrote to another. A reason is "
              + "required and is recorded on the case timeline and in the audit log.")
  ContentResponse content(
      @PathVariable UUID caseId, @Valid @RequestBody ViewContentRequest request) {
    ModerationService.ContentView view =
        moderation.viewContent(caseId, CurrentUser.require().id(), request.reason());
    return new ContentResponse(view.snapshot(), view.reportDetails());
  }

  @PostMapping("/admin/moderation/cases/{caseId}/resolve")
  @PreAuthorize("hasRole('ADMIN')")
  @Operation(
      summary = "Resolve with an action",
      description =
          "DISMISS, WARN (the person is told), HIDE (reviews and content only — a message is never "
              + "taken down) or SUSPEND the account.")
  CaseSummary resolve(@PathVariable UUID caseId, @Valid @RequestBody ResolveRequest request) {
    return summarise(
        moderation.resolve(
            caseId,
            CurrentUser.require().id(),
            request.action(),
            request.note(),
            request.incidentId()));
  }

  private CaseSummary summarise(ModerationCase moderationCase) {
    ModerationReport report = moderation.reportOf(moderationCase);
    return new CaseSummary(
        moderationCase.getId(),
        report.getTargetType(),
        report.getTargetId(),
        report.getReasonCode(),
        moderationCase.getSubjectUserId(),
        moderationCase.getAssigneeId(),
        moderationCase.getStatus(),
        moderationCase.getAction(),
        moderationCase.hasSnapshot(),
        moderationCase.getIncidentId(),
        moderationCase.getCreatedAt(),
        moderationCase.getResolvedAt());
  }
}
