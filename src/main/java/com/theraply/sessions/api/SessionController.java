package com.theraply.sessions.api;

import com.theraply.sessions.SessionStatus;
import com.theraply.sessions.application.SessionService;
import com.theraply.sessions.domain.SessionEvent;
import com.theraply.sessions.domain.SessionSummary;
import com.theraply.sessions.domain.SessionWrapUp;
import com.theraply.sessions.domain.TherapySession;
import com.theraply.shared.security.CurrentUser;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Live sessions (section 5.8).
 *
 * <p>Note what is not here: no recording, no transcript, no endpoint that returns anything said
 * during a session. The only text this controller handles is the summary the therapist chooses to
 * write for the patient afterwards. Private notes are a different module with a different policy
 * (N2), and nothing here links to them.
 */
@RestController
@RequestMapping("/api/v1/sessions")
@PreAuthorize("hasAnyRole('PATIENT','THERAPIST')")
@Tag(name = "Sessions")
class SessionController {

  @Schema(description = "A session as either participant sees it.")
  record SessionResponse(
      UUID sessionId,
      UUID appointmentId,
      UUID patientId,
      UUID therapistId,
      SessionFormat mode,
      SessionStatus status,
      Instant scheduledStart,
      Instant scheduledEnd,
      Instant startedAt,
      Instant endedAt,
      Integer durationSeconds) {

    static SessionResponse of(TherapySession session) {
      return new SessionResponse(
          session.getId(),
          session.getAppointmentId(),
          session.getPatientId(),
          session.getTherapistId(),
          session.getMode(),
          session.getStatus(),
          session.getScheduledStart(),
          session.getScheduledEnd(),
          session.getStartedAt(),
          session.getEndedAt(),
          session.getDurationSeconds());
    }
  }

  @Schema(
      description =
          "Everything needed to enter the room. The token is short-lived and scoped to this "
              + "session and this participant; media does not pass through this backend.")
  record JoinResponse(
      UUID sessionId,
      SessionStatus status,
      SessionFormat mode,
      String roomRef,
      String token,
      long expiresInSeconds) {

    /** Never print a live room credential (N7). */
    @Override
    public String toString() {
      return "JoinResponse[sessionId=" + sessionId + ", status=" + status + "]";
    }
  }

  record SummaryRequest(@NotBlank @Size(max = 20000) String content) {

    @Override
    public String toString() {
      return "SummaryRequest[]";
    }
  }

  @Schema(description = "The patient-visible summary of a session.")
  record SummaryResponse(UUID sessionId, String content, Instant updatedAt) {

    static SummaryResponse of(SessionSummary summary) {
      return new SummaryResponse(
          summary.getSessionId(), summary.getContent(), summary.getUpdatedAt());
    }

    @Override
    public String toString() {
      return "SummaryResponse[sessionId=" + sessionId + "]";
    }
  }

  @Schema(description = "The therapist's post-session checklist. Progress only, never content.")
  record WrapUpResponse(
      UUID sessionId,
      boolean summaryWritten,
      boolean privateNoteWritten,
      boolean goalsReviewed,
      boolean worksheetAssigned,
      boolean nextAppointmentSet,
      List<SessionWrapUp.Step> remainingSteps,
      Instant completedAt) {

    static WrapUpResponse of(SessionWrapUp wrapUp) {
      return new WrapUpResponse(
          wrapUp.getSessionId(),
          wrapUp.isSummaryWritten(),
          wrapUp.isPrivateNoteWritten(),
          wrapUp.isGoalsReviewed(),
          wrapUp.isWorksheetAssigned(),
          wrapUp.isNextAppointmentSet(),
          wrapUp.remainingSteps(),
          wrapUp.getCompletedAt());
    }
  }

  record WrapUpStepRequest(@NotNull SessionWrapUp.Step step) {}

  record QualityRequest(@NotNull SessionEvent.Quality quality) {}

  record SessionEventResponse(
      UUID userId, SessionEvent.Kind kind, SessionEvent.Quality quality, Instant occurredAt) {

    static SessionEventResponse of(SessionEvent event) {
      return new SessionEventResponse(
          event.getUserId(), event.getKind(), event.getQuality(), event.getOccurredAt());
    }
  }

  private final SessionService sessions;

  SessionController(SessionService sessions) {
    this.sessions = sessions;
  }

  @GetMapping
  @Operation(summary = "My sessions, most recent first")
  List<SessionResponse> mine() {
    return sessions.forUser(CurrentUser.require().id()).stream().map(SessionResponse::of).toList();
  }

  @GetMapping("/{sessionId}")
  @Operation(summary = "One session")
  SessionResponse one(@PathVariable UUID sessionId) {
    return SessionResponse.of(sessions.requireParticipant(sessionId, CurrentUser.require().id()));
  }

  @PostMapping("/{sessionId}/join")
  @Operation(
      summary = "Enter the room",
      description = "Opens shortly before the scheduled start; 422 outside that window.")
  JoinResponse join(@PathVariable UUID sessionId) {
    SessionService.JoinResult result = sessions.join(sessionId, CurrentUser.require().id());
    return new JoinResponse(
        result.session().getId(),
        result.session().getStatus(),
        result.session().getMode(),
        result.ticket().roomRef(),
        result.ticket().token(),
        result.ticket().validFor().toSeconds());
  }

  @PostMapping("/{sessionId}/leave")
  @Operation(summary = "Record that I left the room")
  SessionResponse leave(@PathVariable UUID sessionId) {
    return SessionResponse.of(sessions.recordLeave(sessionId, CurrentUser.require().id()));
  }

  @PostMapping("/{sessionId}/quality")
  @Operation(summary = "Report connection quality", description = "Telemetry only; no content.")
  SessionResponse quality(
      @PathVariable UUID sessionId, @Valid @RequestBody QualityRequest request) {
    return SessionResponse.of(
        sessions.recordQuality(sessionId, CurrentUser.require().id(), request.quality()));
  }

  @PostMapping("/{sessionId}/end")
  @PreAuthorize("hasRole('THERAPIST')")
  @Operation(summary = "End the session", description = "Therapist only; opens the wrap-up.")
  SessionResponse end(@PathVariable UUID sessionId) {
    return SessionResponse.of(sessions.end(sessionId, CurrentUser.require().id()));
  }

  @GetMapping("/{sessionId}/events")
  @Operation(summary = "Join, leave and connection events for this session")
  List<SessionEventResponse> events(@PathVariable UUID sessionId) {
    return sessions.eventsOf(sessionId, CurrentUser.require().id()).stream()
        .map(SessionEventResponse::of)
        .toList();
  }

  // --- summary, visible to both ---

  @PutMapping("/{sessionId}/summary")
  @PreAuthorize("hasRole('THERAPIST')")
  @Operation(
      summary = "Write the patient-visible summary",
      description =
          "This is the patient-facing record of the session. Anything the therapist wants to keep "
              + "to themselves belongs in a private note, which is a separate resource.")
  SummaryResponse writeSummary(
      @PathVariable UUID sessionId, @Valid @RequestBody SummaryRequest request) {
    return SummaryResponse.of(
        sessions.writeSummary(sessionId, CurrentUser.require().id(), request.content()));
  }

  @GetMapping("/{sessionId}/summary")
  @Operation(summary = "The session summary, if the therapist has written one")
  SummaryResponse summary(@PathVariable UUID sessionId) {
    return sessions
        .summaryOf(sessionId, CurrentUser.require().id())
        .map(SummaryResponse::of)
        .orElseThrow(com.theraply.shared.error.NotFoundException::new);
  }

  // --- wrap-up, therapist only ---

  @GetMapping("/{sessionId}/wrap-up")
  @PreAuthorize("hasRole('THERAPIST')")
  @Operation(summary = "My post-session checklist")
  WrapUpResponse wrapUp(@PathVariable UUID sessionId) {
    return WrapUpResponse.of(sessions.wrapUpOf(sessionId, CurrentUser.require().id()));
  }

  @PostMapping("/{sessionId}/wrap-up/steps")
  @PreAuthorize("hasRole('THERAPIST')")
  @Operation(summary = "Mark a checklist step done")
  WrapUpResponse completeStep(
      @PathVariable UUID sessionId, @Valid @RequestBody WrapUpStepRequest request) {
    return WrapUpResponse.of(
        sessions.completeWrapUpStep(sessionId, CurrentUser.require().id(), request.step()));
  }

  @PostMapping("/{sessionId}/wrap-up/finish")
  @PreAuthorize("hasRole('THERAPIST')")
  @Operation(
      summary = "Finish the wrap-up",
      description = "No step is mandatory; a therapist may have good reason to skip one.")
  WrapUpResponse finishWrapUp(@PathVariable UUID sessionId) {
    return WrapUpResponse.of(sessions.finishWrapUp(sessionId, CurrentUser.require().id()));
  }

  @GetMapping("/wrap-ups/outstanding")
  @PreAuthorize("hasRole('THERAPIST')")
  @Operation(summary = "Sessions I have not wrapped up yet")
  List<WrapUpResponse> outstanding() {
    return sessions.outstandingWrapUps(CurrentUser.require().id()).stream()
        .map(WrapUpResponse::of)
        .toList();
  }
}
