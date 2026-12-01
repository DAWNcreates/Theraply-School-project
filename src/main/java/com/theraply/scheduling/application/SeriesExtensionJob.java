package com.theraply.scheduling.application;

import com.theraply.scheduling.domain.AppointmentSeries;
import com.theraply.scheduling.infra.AppointmentSeriesRepository;
import java.time.Clock;
import java.time.Instant;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Keeps recurring series topped up to the rolling horizon (section 5.6).
 *
 * <p>An open-ended weekly series cannot be booked out forever, so occurrences are created a horizon
 * at a time and this job extends them as the horizon moves. Booking is idempotent in effect: an
 * occurrence that already exists clashes with itself and is skipped, so running the job twice
 * changes nothing.
 */
@Component
public class SeriesExtensionJob {

  /** What one run did, returned so tests can call {@link #run()} directly. */
  public record Result(int seriesExamined, int appointmentsAdded) {}

  private final AppointmentSeriesRepository series;
  private final SeriesService seriesService;
  private final Clock clock;

  SeriesExtensionJob(AppointmentSeriesRepository series, SeriesService seriesService, Clock clock) {
    this.series = series;
    this.seriesService = seriesService;
    this.clock = clock;
  }

  /** Nightly, well away from the licence-expiry job. */
  @Scheduled(cron = "0 45 2 * * *", zone = "UTC")
  public void runScheduled() {
    run();
  }

  @Transactional
  public Result run() {
    Instant now = clock.instant();
    int added = 0;
    var active = series.findByStatus(AppointmentSeries.Status.ACTIVE);

    for (AppointmentSeries found : active) {
      added += seriesService.generate(found, now).booked().size();
    }
    return new Result(active.size(), added);
  }
}
