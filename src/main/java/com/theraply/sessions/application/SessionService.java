package com.theraply.sessions.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.clinical.PrivateNoteWritten;
import com.theraply.scheduling.AppointmentBooked;
import com.theraply.scheduling.AppointmentChanged;
import com.theraply.scheduling.AppointmentStatus;
import com.theraply.sessions.domain.SessionEvent;
import com.theraply.sessions.domain.SessionSummary;
import com.theraply.sessions.domain.SessionWrapUp;
import com.theraply.sessions.domain.TherapySession;
import com.theraply.sessions.domain.VideoPort;
import com.theraply.sessions.infra.SessionEventRepository;
import com.theraply.sessions.infra.SessionRepository;
import com.theraply.sessions.infra.SessionSummaryRepository;
import com.theraply.sessions.infra.SessionWrapUpRepository;
import com.theraply.shared.error.ForbiddenException;
import com.theraply.shared.error.NotFoundException;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.modulith.events.ApplicationModuleListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The life of a live session (section 5.8).
 *
 * <p>Sessions are created from appointments by module events rather than by an endpoint, so one
 * cannot exist without a booking behind it. Nothing here touches media: the {@link VideoPort} hands
 * out a room reference and a short-lived join token, and the clients talk to the provider directly.
 * There is no recording and no transcription anywhere in this module.
 */
@Service
public class SessionService {

  /** What a participant needs to enter the room. */
  public record JoinResult(TherapySession session, VideoPort.JoinTicket ticket) {}

  private final SessionRepository sessions;
  private final SessionEventRepository events;
  private final SessionSummaryRepository summaries;
  private final SessionWrapUpRepository wrapUps;
  private final VideoPort video;
  private final AuditService audit;
  private final SessionProperties properties;
  private final Clock clock;

  SessionService(
      SessionRepository sessions,
      SessionEventRepository events,
      SessionSummaryRepository summaries,
      SessionWrapUpRepository wrapUps,
      VideoPort video,
      AuditService audit,
      SessionProperties properties,
      Clock clock) {
    this.sessions = sessions;
    this.events = events;
    this.summaries = summaries;
    this.wrapUps = wrapUps;
    this.video = video;
    this.audit = audit;
    this.properties = properties;
    this.clock = clock;
  }

  // --- lifecycle driven by scheduling ---

  /** Idempotent: a repeated event must not create a second session for one appointment. */
  @ApplicationModuleListener
  void onAppointmentBooked(AppointmentBooked event) {
    if (sessions.findByAppointmentId(event.appointmentId()).isPresent()) {
      return;
    }
    sessions.save(
        new TherapySession(
            event.appointmentId(),
            event.patientId(),
            event.therapistId(),
            event.format(),
            event.startsAt(),
            event.endsAt(),
            clock.instant()));
  }

  /** A cancelled or rescheduled appointment takes its session with it. */
  @ApplicationModuleListener
  void onAppointmentChanged(AppointmentChanged event) {
    if (event.to() != AppointmentStatus.CANCELLED && event.to() != AppointmentStatus.RESCHEDULED) {
      return;
    }
    sessions
        .findByAppointmentId(event.appointmentId())
        .filter(session -> session.getStatus().isJoinable())
        .ifPresent(
            session -> {
              session.cancel(clock.instant());
              sessions.save(session);
            });
  }

  /** The wrap-up ticks its private-note step from an event, never by reading the note (N2). */
  @ApplicationModuleListener
  void onPrivateNoteWritten(PrivateNoteWritten event) {
    if (event.sessionId() == null) {
      return;
    }
    wrapUps
        .findById(event.sessionId())
        .ifPresent(
            wrapUp -> {
              wrapUp.complete(SessionWrapUp.Step.PRIVATE_NOTE, clock.instant());
              wrapUps.save(wrapUp);
            });
  }

  // --- joining and running ---

  /**
   * Lets a participant into the room.
   *
   * @throws com.theraply.shared.error.ApiException 404 when the session is not theirs, 422 outside
   *     the join window or once the session is over
   */
  @Transactional
  public JoinResult join(UUID sessionId, UUID userId) {
    TherapySession session = requireParticipant(sessionId, userId);
    Instant now = clock.instant();

    if (!session.getStatus().isJoinable()) {
      throw SessionErrors.sessionNotJoinable(session.getStatus().name());
    }
    if (!session.isWithinJoinWindow(now, properties.joinWindow(), properties.graceperiod())) {
      throw SessionErrors.outsideJoinWindow(properties.joinWindow().toMinutes());
    }

    if (session.getRoomRef() == null) {
      session.attachRoom(video.createRoom(session.getId(), session.getMode()), now);
    }
    session.recordJoin(now);
    events.save(new SessionEvent(sessionId, userId, SessionEvent.Kind.JOINED, null, now));

    // Both parties present means the session is genuinely under way, which is what starts the
    // timer.
    if (hasJoined(sessionId, session.getPatientId())
        && hasJoined(sessionId, session.getTherapistId())) {
      session.begin(now);
    }
    sessions.save(session);

    audit.record(
        new AuditEntry(
            "SESSION_JOINED",
            "SESSION",
            sessionId.toString(),
            session.getPatientId(),
            AuditOutcome.SUCCESS));

    return new JoinResult(session, video.issueJoinToken(session.getRoomRef(), sessionId, userId));
  }

  @Transactional
  public TherapySession recordLeave(UUID sessionId, UUID userId) {
    TherapySession session = requireParticipant(sessionId, userId);
    events.save(new SessionEvent(sessionId, userId, SessionEvent.Kind.LEFT, null, clock.instant()));
    return session;
  }

  @Transactional
  public TherapySession recordQuality(UUID sessionId, UUID userId, SessionEvent.Quality quality) {
    TherapySession session = requireParticipant(sessionId, userId);
    events.save(
        new SessionEvent(
            sessionId, userId, SessionEvent.Kind.CONNECTION_QUALITY, quality, clock.instant()));
    return session;
  }

  /**
   * Ends the session. Therapist only: the session is theirs to close, and a patient disconnecting
   * is not the same as a session being over.
   */
  @Transactional
  public TherapySession end(UUID sessionId, UUID therapistId) {
    TherapySession session = requireParticipant(sessionId, therapistId);
    if (!session.getTherapistId().equals(therapistId)) {
      throw new ForbiddenException();
    }
    Instant now = clock.instant();

    try {
      session.complete(now);
    } catch (IllegalStateException e) {
      throw SessionErrors.invalidSessionTransition(session.getStatus().name());
    }
    events.save(
        new SessionEvent(sessionId, therapistId, SessionEvent.Kind.ENDED_BY_THERAPIST, null, now));
    if (session.getRoomRef() != null) {
      video.closeRoom(session.getRoomRef());
    }
    sessions.save(session);

    // The wrap-up checklist exists from the moment there is something to wrap up.
    wrapUps.save(new SessionWrapUp(sessionId, therapistId, now));

    audit.record(
        new AuditEntry(
            "SESSION_COMPLETED",
            "SESSION",
            sessionId.toString(),
            session.getPatientId(),
            AuditOutcome.SUCCESS));
    return session;
  }

  // --- summary and wrap-up ---

  /** The patient-visible summary. Written by the therapist, readable by both. */
  @Transactional
  public SessionSummary writeSummary(UUID sessionId, UUID therapistId, String content) {
    TherapySession session = requireParticipant(sessionId, therapistId);
    if (!session.getTherapistId().equals(therapistId)) {
      throw new ForbiddenException();
    }
    if (!session.getStatus().allowsWrapUp()) {
      throw SessionErrors.sessionNotComplete(session.getStatus().name());
    }
    Instant now = clock.instant();

    SessionSummary summary =
        summaries
            .findById(sessionId)
            .map(
                existing -> {
                  existing.update(content, now);
                  return existing;
                })
            .orElseGet(
                () ->
                    new SessionSummary(
                        sessionId, session.getPatientId(), therapistId, content, now));

    wrapUps
        .findById(sessionId)
        .ifPresent(wrapUp -> wrapUp.complete(SessionWrapUp.Step.SUMMARY, now));

    audit.record(
        new AuditEntry(
            "SESSION_SUMMARY_WRITTEN",
            "SESSION_SUMMARY",
            sessionId.toString(),
            session.getPatientId(),
            AuditOutcome.SUCCESS));
    return summaries.save(summary);
  }

  @Transactional(readOnly = true)
  public Optional<SessionSummary> summaryOf(UUID sessionId, UUID userId) {
    requireParticipant(sessionId, userId);
    return summaries.findById(sessionId).filter(summary -> summary.isVisibleTo(userId));
  }

  @Transactional(readOnly = true)
  public SessionWrapUp wrapUpOf(UUID sessionId, UUID therapistId) {
    TherapySession session = requireParticipant(sessionId, therapistId);
    if (!session.getTherapistId().equals(therapistId)) {
      throw new ForbiddenException();
    }
    return wrapUps.findById(sessionId).orElseThrow(NotFoundException::new);
  }

  @Transactional
  public SessionWrapUp completeWrapUpStep(
      UUID sessionId, UUID therapistId, SessionWrapUp.Step step) {
    SessionWrapUp wrapUp = wrapUpOf(sessionId, therapistId);
    wrapUp.complete(step, clock.instant());
    return wrapUps.save(wrapUp);
  }

  @Transactional
  public SessionWrapUp finishWrapUp(UUID sessionId, UUID therapistId) {
    SessionWrapUp wrapUp = wrapUpOf(sessionId, therapistId);
    wrapUp.finish(clock.instant());
    return wrapUps.save(wrapUp);
  }

  /** Sessions this therapist has not wrapped up, for their dashboard. */
  @Transactional(readOnly = true)
  public List<SessionWrapUp> outstandingWrapUps(UUID therapistId) {
    return wrapUps.findOutstanding(therapistId);
  }

  // --- reads ---

  @Transactional(readOnly = true)
  public List<TherapySession> forUser(UUID userId) {
    return sessions.findForUser(userId);
  }

  @Transactional(readOnly = true)
  public List<SessionEvent> eventsOf(UUID sessionId, UUID userId) {
    requireParticipant(sessionId, userId);
    return events.findBySessionIdOrderByOccurredAtAsc(sessionId);
  }

  /** 404 rather than 403 when the session is not the caller's (IDOR). */
  @Transactional(readOnly = true)
  public TherapySession requireParticipant(UUID sessionId, UUID userId) {
    return sessions
        .findById(sessionId)
        .filter(session -> session.involves(userId))
        .orElseThrow(NotFoundException::new);
  }

  private boolean hasJoined(UUID sessionId, UUID userId) {
    return events.existsBySessionIdAndUserIdAndKind(sessionId, userId, SessionEvent.Kind.JOINED);
  }
}
