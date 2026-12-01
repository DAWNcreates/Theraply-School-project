package com.theraply.admin.application;

import com.theraply.admin.infra.MetricsSnapshotStore;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Platform analytics (section 5.16, N9).
 *
 * <p>Two rules run through everything here. The numbers come from a nightly snapshot rather than
 * live queries, so a dashboard cannot be used to watch individuals in real time. And every number
 * that leaves this class has been through {@link AnalyticsProperties#visible(int)}: a count below
 * the threshold comes back as {@code null} and the response says which fields were withheld, rather
 * than rounding it to something that looks like data.
 */
@Service
public class AnalyticsService {

  private static final Logger log = LoggerFactory.getLogger(AnalyticsService.class);

  /** A number a reader may see, or {@code null} when the cohort behind it is too small. */
  public record Metric(String name, Integer value, boolean suppressed) {

    static Metric of(String name, int raw, AnalyticsProperties properties) {
      Integer visible = properties.visible(raw);
      return new Metric(name, visible, visible == null);
    }
  }

  /** One day, ready to show. */
  public record DayView(LocalDate date, List<Metric> metrics, Double averageSessionMinutes) {}

  /** A retention cell, suppressed as a whole when the cohort is small. */
  public record RetentionCell(
      LocalDate cohortWeek,
      int weeksSince,
      Integer cohortSize,
      Integer activeUsers,
      boolean suppressed) {}

  private final MetricsSnapshotStore store;
  private final AnalyticsProperties properties;
  private final Clock clock;

  AnalyticsService(MetricsSnapshotStore store, AnalyticsProperties properties, Clock clock) {
    this.store = store;
    this.properties = properties;
    this.clock = clock;
  }

  /**
   * The nightly snapshot. Recomputes yesterday, and the day before as well, because events arrive
   * late: a session that ended at 23:58 may be written after midnight.
   */
  @Scheduled(cron = "${theraply.analytics.snapshot-cron:0 20 2 * * *}")
  @Transactional
  public void snapshot() {
    LocalDate today = LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC);
    store.computeAndStore(today.minusDays(1), clock.instant());
    store.computeAndStore(today.minusDays(2), clock.instant());
    store.computeRetention(today, properties.retentionWeeks(), clock.instant());
    log.info("Platform metrics snapshot computed for {} and the day before", today.minusDays(1));
  }

  /** Recomputes one named day, for backfilling and for the demo. */
  @Transactional
  public DayView computeFor(LocalDate date) {
    return view(store.computeAndStore(date, clock.instant()));
  }

  /** The most recent stored day, or today recomputed if nothing has been stored yet. */
  @Transactional
  public DayView overview() {
    LocalDate today = LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC);
    List<MetricsSnapshotStore.DailyMetrics> recent = store.between(today.minusDays(7), today);
    if (recent.isEmpty()) {
      return computeFor(today);
    }
    return view(recent.getLast());
  }

  /** A range of stored days, oldest first. */
  @Transactional(readOnly = true)
  public List<DayView> timeSeries(LocalDate from, LocalDate to) {
    return store.between(from, to).stream().map(this::view).toList();
  }

  /** Weekly retention, suppressed cohort by cohort. */
  @Transactional(readOnly = true)
  public List<RetentionCell> retention() {
    LocalDate since =
        LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC)
            .minusWeeks(properties.retentionWeeks());
    return store.retention(since).stream()
        .map(
            point -> {
              Integer cohort = properties.visible(point.cohortSize());
              Integer active = properties.visible(point.active());
              // A small cohort is withheld whole: publishing "active" without "size" would let a
              // reader infer the size from a later, larger week.
              boolean suppressed = cohort == null || active == null;
              return new RetentionCell(
                  point.cohortWeek(),
                  point.weeksSince(),
                  suppressed ? null : cohort,
                  suppressed ? null : active,
                  suppressed);
            })
        .toList();
  }

  private DayView view(MetricsSnapshotStore.DailyMetrics day) {
    List<Metric> metrics =
        List.of(
            Metric.of("totalUsers", day.totalUsers(), properties),
            Metric.of("totalPatients", day.totalPatients(), properties),
            Metric.of("totalTherapists", day.totalTherapists(), properties),
            Metric.of("newUsers", day.newUsers(), properties),
            Metric.of("activeUsers", day.activeUsers(), properties),
            Metric.of("activeCareRelationships", day.activeCareRelationships(), properties),
            Metric.of("appointmentsBooked", day.appointmentsBooked(), properties),
            Metric.of("appointmentsCompleted", day.appointmentsCompleted(), properties),
            Metric.of("appointmentsCancelled", day.appointmentsCancelled(), properties),
            Metric.of("appointmentsNoShow", day.appointmentsNoShow(), properties),
            Metric.of("messagesSent", day.messagesSent(), properties),
            Metric.of("conversationsActive", day.conversationsActive(), properties),
            Metric.of("journalEntriesWritten", day.journalEntriesWritten(), properties),
            Metric.of("checkInsRecorded", day.checkInsRecorded(), properties),
            Metric.of("safetyIncidentsOpened", day.safetyIncidentsOpened(), properties),
            Metric.of("moderationCasesOpened", day.moderationCasesOpened(), properties));

    // An average over a handful of sessions is close to a statement about those sessions, so it
    // follows the same threshold as the count it is derived from.
    Double average =
        properties.visible(day.appointmentsCompleted()) == null
            ? null
            : day.averageSessionMinutes();
    return new DayView(day.date(), metrics, average);
  }
}
