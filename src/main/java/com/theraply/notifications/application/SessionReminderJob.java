package com.theraply.notifications.application;

import com.theraply.notifications.NotificationType;
import com.theraply.scheduling.SchedulingApi;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Reminds both parties before a session, and dispatches anything else that has come due (section
 * 5.13).
 *
 * <p>Idempotent by construction rather than by scheduling discipline. Each reminder carries a
 * dedupe key built from the appointment, the recipient and the lead time, and that key is unique in
 * the database — so a run that overlaps the previous one, a retry after a crash, or two instances
 * running at once all produce the same single reminder. This is what the brief means by
 * "ShedLock-ready": correctness does not depend on the lock.
 */
@Component
public class SessionReminderJob {

  /**
   * @param leadTimes how far ahead of a session to remind, longest first
   * @param batchSize how many due notifications one run dispatches
   */
  @ConfigurationProperties("theraply.notifications.reminders")
  public record ReminderProperties(java.util.List<Duration> leadTimes, int batchSize) {

    public ReminderProperties {
      leadTimes =
          leadTimes == null || leadTimes.isEmpty()
              ? java.util.List.of(Duration.ofHours(24), Duration.ofHours(1))
              : java.util.List.copyOf(leadTimes);
      batchSize = batchSize <= 0 ? 200 : batchSize;
    }
  }

  /** What one run did, returned so tests can call {@link #run()} directly. */
  public record Result(int remindersScheduled, int notificationsDispatched) {}

  private final SchedulingApi scheduling;
  private final NotificationService notifications;
  private final ReminderProperties properties;
  private final Clock clock;

  SessionReminderJob(
      SchedulingApi scheduling,
      NotificationService notifications,
      ReminderProperties properties,
      Clock clock) {
    this.scheduling = scheduling;
    this.notifications = notifications;
    this.properties = properties;
    this.clock = clock;
  }

  /** Every five minutes: often enough for a one-hour reminder to be roughly on time. */
  @Scheduled(cron = "0 */5 * * * *", zone = "UTC")
  public void runScheduled() {
    run();
  }

  @Transactional
  public Result run() {
    Instant now = clock.instant();
    int scheduled = 0;

    for (Duration lead : properties.leadTimes()) {
      // Sessions whose lead-time moment has arrived but which have not yet started. A session
      // inside a shorter lead time is matched by that window too, which is why the dedupe key
      // includes the lead: the 24-hour and 1-hour reminders are different notifications.
      for (SchedulingApi.AppointmentView appointment :
          scheduling.startingBetween(now, now.plus(lead))) {
        scheduled += remind(appointment, lead, now);
      }
    }
    return new Result(scheduled, notifications.dispatchDue(properties.batchSize()));
  }

  private int remind(SchedulingApi.AppointmentView appointment, Duration lead, Instant now) {
    int created = 0;
    for (UUID recipient : java.util.List.of(appointment.patientId(), appointment.therapistId())) {
      Map<String, String> payload = new LinkedHashMap<>();
      payload.put("appointmentId", appointment.appointmentId().toString());
      payload.put("startsAt", appointment.startsAt().toString());
      payload.put("format", appointment.format().name());
      payload.put("deepLink", "/appointments/" + appointment.appointmentId());

      boolean createdOne =
          notifications
              .schedule(
                  recipient,
                  NotificationType.SESSION_REMINDER,
                  payload,
                  now,
                  dedupeKey(appointment.appointmentId(), recipient, lead))
              .isPresent();
      if (createdOne) {
        created++;
      }
    }
    return created;
  }

  /** Stable across runs: the same appointment, person and lead time always produce this key. */
  private static String dedupeKey(UUID appointmentId, UUID recipientId, Duration lead) {
    return "SESSION_REMINDER:" + appointmentId + ":" + recipientId + ":" + lead.toMinutes();
  }
}
