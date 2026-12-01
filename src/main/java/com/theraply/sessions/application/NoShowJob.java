package com.theraply.sessions.application;

import com.theraply.sessions.SessionStatus;
import com.theraply.sessions.domain.TherapySession;
import com.theraply.sessions.infra.SessionRepository;
import java.time.Clock;
import java.time.Instant;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Closes sessions nobody attended (section 5.8).
 *
 * <p>Two different endings, deliberately distinguished. A session nobody joined at all is MISSED. A
 * session that was under way and never properly ended is closed as a technical failure rather than
 * a no-show, because the patient did turn up and should not be recorded — or billed — as though
 * they had not.
 */
@Component
public class NoShowJob {

  /** What one run did, returned so tests can call {@link #run()} directly. */
  public record Result(int missed, int technicalFailures) {}

  private final SessionRepository sessions;
  private final SessionProperties properties;
  private final Clock clock;

  NoShowJob(SessionRepository sessions, SessionProperties properties, Clock clock) {
    this.sessions = sessions;
    this.properties = properties;
    this.clock = clock;
  }

  /** Every ten minutes: fine-grained enough for a grace period measured in minutes. */
  @Scheduled(cron = "0 */10 * * * *", zone = "UTC")
  public void runScheduled() {
    run();
  }

  @Transactional
  public Result run() {
    Instant now = clock.instant();
    int missed = 0;
    int failures = 0;

    for (TherapySession session : sessions.findOpenStartedBefore(now)) {
      if (session.isNoShow(now, properties.gracePeriod())) {
        session.markMissed(now);
        sessions.save(session);
        missed++;
      } else if (session.getStatus() != SessionStatus.SCHEDULED
          && now.isAfter(session.getScheduledEnd().plus(properties.gracePeriod()))) {
        // Someone was there but the session was never closed properly.
        session.markTechnicalFailure(now);
        sessions.save(session);
        failures++;
      }
    }
    return new Result(missed, failures);
  }
}
