package com.theraply.sessions.domain;

import com.theraply.sessions.SessionStatus;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

/**
 * One live session, created from a confirmed appointment (section 5.8).
 *
 * <p>Holds no content of any kind: what was said is not recorded, not transcribed and not stored.
 * What the therapist chooses to share afterwards goes in {@code SessionSummary}; what they keep to
 * themselves goes in a private note, in a different module entirely (N2).
 */
@Entity
@Table(name = "therapy_session")
public class TherapySession {

  @Id private UUID id;

  @Column(name = "appointment_id", nullable = false, updatable = false)
  private UUID appointmentId;

  @Column(name = "patient_id", nullable = false, updatable = false)
  private UUID patientId;

  @Column(name = "therapist_id", nullable = false, updatable = false)
  private UUID therapistId;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, updatable = false)
  private SessionFormat mode;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private SessionStatus status = SessionStatus.SCHEDULED;

  /** Opaque handle from the video provider; meaningless without a join token. */
  @Column(name = "room_ref")
  private String roomRef;

  @Column(name = "scheduled_start", nullable = false)
  private Instant scheduledStart;

  @Column(name = "scheduled_end", nullable = false)
  private Instant scheduledEnd;

  @Column(name = "started_at")
  private Instant startedAt;

  @Column(name = "ended_at")
  private Instant endedAt;

  @Column(name = "duration_seconds")
  private Integer durationSeconds;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected TherapySession() {}

  public TherapySession(
      UUID appointmentId,
      UUID patientId,
      UUID therapistId,
      SessionFormat mode,
      Instant scheduledStart,
      Instant scheduledEnd,
      Instant now) {
    this.id = UUID.randomUUID();
    this.appointmentId = appointmentId;
    this.patientId = patientId;
    this.therapistId = therapistId;
    this.mode = mode;
    this.scheduledStart = scheduledStart;
    this.scheduledEnd = scheduledEnd;
    this.createdAt = now;
    this.updatedAt = now;
  }

  /**
   * Whether the join window is open: from {@code joinWindow} before the scheduled start until the
   * scheduled end plus a grace period.
   *
   * <p>Opening early matters — people arrive before the hour — and closing is generous, because a
   * session that overruns should not lock out the person still in it.
   */
  public boolean isWithinJoinWindow(Instant now, Duration joinWindow, Duration grace) {
    return !now.isBefore(scheduledStart.minus(joinWindow))
        && !now.isAfter(scheduledEnd.plus(grace));
  }

  /** Nobody joined and the grace period has passed. */
  public boolean isNoShow(Instant now, Duration grace) {
    return status == SessionStatus.SCHEDULED && now.isAfter(scheduledStart.plus(grace));
  }

  public void attachRoom(String roomRef, Instant now) {
    this.roomRef = roomRef;
    this.updatedAt = now;
  }

  /** The first participant through the door puts the session into WAITING. */
  public void recordJoin(Instant now) {
    if (status == SessionStatus.SCHEDULED) {
      transitionTo(SessionStatus.WAITING, now);
    }
  }

  /** Both parties present: the session is under way and the timer starts. */
  public void begin(Instant now) {
    if (status == SessionStatus.IN_PROGRESS) {
      return;
    }
    transitionTo(SessionStatus.IN_PROGRESS, now);
    this.startedAt = now;
  }

  public void complete(Instant now) {
    transitionTo(SessionStatus.COMPLETED, now);
    this.endedAt = now;
    this.durationSeconds =
        startedAt == null ? 0 : (int) Duration.between(startedAt, now).toSeconds();
  }

  public void markMissed(Instant now) {
    transitionTo(SessionStatus.MISSED, now);
    this.endedAt = now;
  }

  public void cancel(Instant now) {
    transitionTo(SessionStatus.CANCELLED, now);
    this.endedAt = now;
  }

  public void markTechnicalFailure(Instant now) {
    transitionTo(SessionStatus.TECH_FAILURE, now);
    this.endedAt = now;
  }

  private void transitionTo(SessionStatus target, Instant now) {
    if (status == target) {
      return;
    }
    if (!status.canTransitionTo(target)) {
      throw new IllegalStateException("Cannot move a session from " + status + " to " + target);
    }
    this.status = target;
    this.updatedAt = now;
  }

  public boolean involves(UUID userId) {
    return patientId.equals(userId) || therapistId.equals(userId);
  }

  public UUID getId() {
    return id;
  }

  public UUID getAppointmentId() {
    return appointmentId;
  }

  public UUID getPatientId() {
    return patientId;
  }

  public UUID getTherapistId() {
    return therapistId;
  }

  public SessionFormat getMode() {
    return mode;
  }

  public SessionStatus getStatus() {
    return status;
  }

  public String getRoomRef() {
    return roomRef;
  }

  public Instant getScheduledStart() {
    return scheduledStart;
  }

  public Instant getScheduledEnd() {
    return scheduledEnd;
  }

  public Instant getStartedAt() {
    return startedAt;
  }

  public Instant getEndedAt() {
    return endedAt;
  }

  public Integer getDurationSeconds() {
    return durationSeconds;
  }
}
