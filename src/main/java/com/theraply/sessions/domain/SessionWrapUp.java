package com.theraply.sessions.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * The therapist's post-session checklist (section 5.8): summary, private note, goals, worksheet,
 * next appointment.
 *
 * <p>Tracks only whether each step was done, never what was written — the content lives in the
 * resource each step is about. That keeps this row safe to read from a dashboard query without
 * dragging clinical text along with it (N2, N7).
 *
 * <p>No step is mandatory. A therapist may have good reason not to assign a worksheet or book a
 * follow-up, and a checklist that refused to close would train people to write something
 * meaningless to get past it.
 */
@Entity
@Table(name = "session_wrap_up")
public class SessionWrapUp {

  /** The steps, in the order the brief gives them. */
  public enum Step {
    SUMMARY,
    PRIVATE_NOTE,
    GOALS,
    WORKSHEET,
    NEXT_APPOINTMENT
  }

  @Id
  @Column(name = "session_id")
  private UUID sessionId;

  @Column(name = "therapist_id", nullable = false, updatable = false)
  private UUID therapistId;

  @Column(name = "summary_written", nullable = false)
  private boolean summaryWritten;

  @Column(name = "private_note_written", nullable = false)
  private boolean privateNoteWritten;

  @Column(name = "goals_reviewed", nullable = false)
  private boolean goalsReviewed;

  @Column(name = "worksheet_assigned", nullable = false)
  private boolean worksheetAssigned;

  @Column(name = "next_appointment_set", nullable = false)
  private boolean nextAppointmentSet;

  @Column(name = "completed_at")
  private Instant completedAt;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected SessionWrapUp() {}

  public SessionWrapUp(UUID sessionId, UUID therapistId, Instant now) {
    this.sessionId = sessionId;
    this.therapistId = therapistId;
    this.createdAt = now;
    this.updatedAt = now;
  }

  /** Records that a step was done. Steps are marked by the code that performs them, not by hand. */
  public void complete(Step step, Instant now) {
    switch (step) {
      case SUMMARY -> summaryWritten = true;
      case PRIVATE_NOTE -> privateNoteWritten = true;
      case GOALS -> goalsReviewed = true;
      case WORKSHEET -> worksheetAssigned = true;
      case NEXT_APPOINTMENT -> nextAppointmentSet = true;
    }
    this.updatedAt = now;
  }

  /** The therapist declaring the wrap-up finished, whether or not every step was ticked. */
  public void finish(Instant now) {
    this.completedAt = now;
    this.updatedAt = now;
  }

  public boolean isOutstanding() {
    return completedAt == null;
  }

  /** What the dashboard shows as still to do. */
  public List<Step> remainingSteps() {
    List<Step> remaining = new ArrayList<>();
    if (!summaryWritten) {
      remaining.add(Step.SUMMARY);
    }
    if (!privateNoteWritten) {
      remaining.add(Step.PRIVATE_NOTE);
    }
    if (!goalsReviewed) {
      remaining.add(Step.GOALS);
    }
    if (!worksheetAssigned) {
      remaining.add(Step.WORKSHEET);
    }
    if (!nextAppointmentSet) {
      remaining.add(Step.NEXT_APPOINTMENT);
    }
    return List.copyOf(remaining);
  }

  public UUID getSessionId() {
    return sessionId;
  }

  public UUID getTherapistId() {
    return therapistId;
  }

  public boolean isSummaryWritten() {
    return summaryWritten;
  }

  public boolean isPrivateNoteWritten() {
    return privateNoteWritten;
  }

  public boolean isGoalsReviewed() {
    return goalsReviewed;
  }

  public boolean isWorksheetAssigned() {
    return worksheetAssigned;
  }

  public boolean isNextAppointmentSet() {
    return nextAppointmentSet;
  }

  public Instant getCompletedAt() {
    return completedAt;
  }
}
