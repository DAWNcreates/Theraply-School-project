package com.theraply.sessions.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.theraply.sessions.SessionStatus;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** The session state machine and the join window, without a database in the way (section 5.8). */
class SessionStatusTest {

  private static final Instant START = Instant.parse("2026-06-10T13:00:00Z");
  private static final Instant END = Instant.parse("2026-06-10T14:00:00Z");
  private static final Duration WINDOW = Duration.ofMinutes(15);
  private static final Duration GRACE = Duration.ofMinutes(15);

  private static TherapySession session() {
    return new TherapySession(
        UUID.randomUUID(),
        UUID.randomUUID(),
        UUID.randomUUID(),
        SessionFormat.VIDEO,
        START,
        END,
        START.minus(Duration.ofDays(1)));
  }

  // --- transitions ---

  @Test
  void aSessionRunsFromScheduledThroughWaitingToCompleted() {
    TherapySession session = session();
    assertThat(session.getStatus()).isEqualTo(SessionStatus.SCHEDULED);

    session.recordJoin(START);
    assertThat(session.getStatus()).isEqualTo(SessionStatus.WAITING);

    session.begin(START);
    assertThat(session.getStatus()).isEqualTo(SessionStatus.IN_PROGRESS);

    session.complete(START.plus(Duration.ofMinutes(50)));
    assertThat(session.getStatus()).isEqualTo(SessionStatus.COMPLETED);
    assertThat(session.getDurationSeconds()).isEqualTo(3000);
  }

  @Test
  void aCompletedSessionIsFinalAndCannotBeReopened() {
    TherapySession session = session();
    session.begin(START);
    session.complete(END);

    assertThatThrownBy(() -> session.markMissed(END)).isInstanceOf(IllegalStateException.class);
    assertThatThrownBy(() -> session.cancel(END)).isInstanceOf(IllegalStateException.class);
  }

  @Test
  void aSessionThatNeverStartedCannotBeCompleted() {
    TherapySession session = session();

    assertThatThrownBy(() -> session.complete(END)).isInstanceOf(IllegalStateException.class);
  }

  @Test
  void joiningTwiceDoesNotMoveTheSessionBackwards() {
    TherapySession session = session();
    session.recordJoin(START);
    session.begin(START);

    session.recordJoin(START.plus(Duration.ofMinutes(1)));

    assertThat(session.getStatus()).isEqualTo(SessionStatus.IN_PROGRESS);
  }

  @Test
  void beginIsIdempotentSoTheTimerIsNotRestarted() {
    TherapySession session = session();
    session.begin(START);
    Instant firstStart = session.getStartedAt();

    session.begin(START.plus(Duration.ofMinutes(5)));

    assertThat(session.getStartedAt()).isEqualTo(firstStart);
  }

  @Test
  void theTransitionTableMatchesWhatTheStatusesClaimAboutThemselves() {
    for (SessionStatus status : SessionStatus.values()) {
      assertThat(status.isFinished()).isNotEqualTo(status.isJoinable());
    }
    assertThat(SessionStatus.COMPLETED.allowsWrapUp()).isTrue();
    assertThat(SessionStatus.MISSED.allowsWrapUp()).isFalse();
    assertThat(SessionStatus.IN_PROGRESS.allowsWrapUp()).isFalse();
  }

  // --- join window ---

  @Test
  void theRoomOpensShortlyBeforeTheStartAndStaysOpenPastTheEnd() {
    TherapySession session = session();

    assertThat(session.isWithinJoinWindow(START.minus(Duration.ofMinutes(20)), WINDOW, GRACE))
        .as("twenty minutes early")
        .isFalse();
    assertThat(session.isWithinJoinWindow(START.minus(Duration.ofMinutes(10)), WINDOW, GRACE))
        .as("ten minutes early")
        .isTrue();
    assertThat(session.isWithinJoinWindow(START.plus(Duration.ofMinutes(30)), WINDOW, GRACE))
        .as("half way through")
        .isTrue();
    // A session that overruns must not lock out the person still in it.
    assertThat(session.isWithinJoinWindow(END.plus(Duration.ofMinutes(10)), WINDOW, GRACE))
        .as("just after the scheduled end")
        .isTrue();
    assertThat(session.isWithinJoinWindow(END.plus(Duration.ofMinutes(30)), WINDOW, GRACE))
        .as("long after the end")
        .isFalse();
  }

  // --- no-show ---

  @Test
  void nobodyJoiningWithinTheGracePeriodIsANoShow() {
    TherapySession session = session();

    assertThat(session.isNoShow(START.plus(Duration.ofMinutes(5)), GRACE)).isFalse();
    assertThat(session.isNoShow(START.plus(Duration.ofMinutes(20)), GRACE)).isTrue();
  }

  /** Someone turned up, so it is not a no-show however it ended. */
  @Test
  void aSessionSomebodyJoinedIsNeverANoShow() {
    TherapySession session = session();
    session.recordJoin(START);

    assertThat(session.isNoShow(START.plus(Duration.ofHours(2)), GRACE)).isFalse();
  }
}
