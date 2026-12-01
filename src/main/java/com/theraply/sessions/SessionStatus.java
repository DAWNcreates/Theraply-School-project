package com.theraply.sessions;

import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

/** The life of a live session (section 5.8). */
public enum SessionStatus {
  /** Booked, join window not open yet. */
  SCHEDULED,
  /** Someone has joined and is waiting for the other party. */
  WAITING,
  /** Both are in the room. */
  IN_PROGRESS,
  /** It happened and the therapist ended it. */
  COMPLETED,
  /** Nobody joined within the grace period. */
  MISSED,
  /** The appointment behind it was cancelled. */
  CANCELLED,
  /**
   * It could not run for technical reasons; not the patient's fault and never billed as a no-show.
   */
  TECH_FAILURE;

  private static final Map<SessionStatus, Set<SessionStatus>> ALLOWED =
      Map.of(
          SCHEDULED, EnumSet.of(WAITING, IN_PROGRESS, MISSED, CANCELLED, TECH_FAILURE),
          WAITING, EnumSet.of(IN_PROGRESS, MISSED, CANCELLED, TECH_FAILURE),
          IN_PROGRESS, EnumSet.of(COMPLETED, TECH_FAILURE),
          COMPLETED, EnumSet.noneOf(SessionStatus.class),
          MISSED, EnumSet.noneOf(SessionStatus.class),
          CANCELLED, EnumSet.noneOf(SessionStatus.class),
          TECH_FAILURE, EnumSet.noneOf(SessionStatus.class));

  /** The explicit transition table (architecture rule 4). */
  public boolean canTransitionTo(SessionStatus target) {
    return ALLOWED.getOrDefault(this, Set.of()).contains(target);
  }

  /** Whether anyone may still join. */
  public boolean isJoinable() {
    return this == SCHEDULED || this == WAITING || this == IN_PROGRESS;
  }

  /** Whether the session is over, however it ended. */
  public boolean isFinished() {
    return !isJoinable();
  }

  /** Only a completed session gets a summary, a note and a wrap-up. */
  public boolean allowsWrapUp() {
    return this == COMPLETED;
  }
}
