package com.theraply.wellbeing.infra;

import com.theraply.wellbeing.application.ProgressSeries;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Bucketed check-in series, computed in SQL (section 5.10).
 *
 * <p>Bucketing happens in the database and in the patient's own zone. That matters more than it
 * looks: "Tuesday" for someone in Auckland is a different range of UTC instants than for someone in
 * Lisbon, and bucketing in Java after fetching rows would quietly put a late-evening check-in on
 * the wrong day. {@code date_trunc(..., at time zone ...)} does it correctly, including across
 * daylight-saving changes, where one local day is 23 or 25 hours long.
 *
 * <p>The metric and bucket are not parameters in the SQL string by accident — they cannot be bound,
 * so they are validated against a fixed allowlist first and are never taken from user input
 * directly.
 */
@Component
public class ProgressSeriesStore {

  /** Columns a series may be computed over. Nothing outside this set reaches the SQL. */
  private static final Set<String> METRICS =
      Set.of(
          "mood",
          "anxiety",
          "stress",
          "sleep_hours",
          "energy",
          "social_activity",
          "exercise_minutes");

  private final JdbcClient jdbc;

  ProgressSeriesStore(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  public static boolean isKnownMetric(String metric) {
    return metric != null && METRICS.contains(metric.toLowerCase(java.util.Locale.ROOT));
  }

  /**
   * Minimum, average and maximum of one metric per bucket.
   *
   * @param zone the patient's zone; buckets are local days, weeks or months in it
   */
  public List<ProgressSeries.Point> series(
      UUID patientId,
      String metric,
      ProgressSeries.Bucket bucket,
      Instant from,
      Instant to,
      ZoneId zone) {

    // Both are checked against allowlists by the caller; this is the second line of defence.
    String column = metric.toLowerCase(java.util.Locale.ROOT);
    if (!METRICS.contains(column)) {
      throw new IllegalArgumentException("Unknown metric");
    }

    String sql =
        """
        select date_trunc(:bucket, occurred_at at time zone :zone) as bucket_start,
               min(%1$s)::numeric as min_value,
               avg(%1$s)::numeric as avg_value,
               max(%1$s)::numeric as max_value,
               count(%1$s)        as sample_count
          from check_in
         where patient_id = :patientId
           and occurred_at >= :from
           and occurred_at < :to
           and %1$s is not null
         group by bucket_start
         order by bucket_start
        """
            .formatted(column);

    return jdbc.sql(sql)
        .param("bucket", bucket.sqlField())
        .param("zone", zone.getId())
        .param("patientId", patientId)
        .param("from", Timestamp.from(from))
        .param("to", Timestamp.from(to))
        .query(
            (rs, rowNum) ->
                new ProgressSeries.Point(
                    rs.getTimestamp("bucket_start").toLocalDateTime().toLocalDate(),
                    rs.getBigDecimal("min_value"),
                    rs.getBigDecimal("avg_value").setScale(2, java.math.RoundingMode.HALF_UP),
                    rs.getBigDecimal("max_value"),
                    rs.getLong("sample_count")))
        .list();
  }

  /** How often each activity of a goal was completed in a window, for the goal-progress roll-up. */
  public List<ProgressSeries.ActivityRollUp> goalProgress(UUID goalId, Instant from, Instant to) {
    return jdbc.sql(
            """
            select a.id            as activity_id,
                   a.title         as title,
                   a.target_count  as target_count,
                   count(l.id) filter (where l.completed) as completed_count
              from goal_activity a
              left join activity_log l
                on l.activity_id = a.id
               and l.occurred_on >= cast(:from as date)
               and l.occurred_on <= cast(:to as date)
             where a.goal_id = :goalId
             group by a.id, a.title, a.target_count
             order by a.title
            """)
        .param("goalId", goalId)
        .param("from", Timestamp.from(from))
        .param("to", Timestamp.from(to))
        .query(
            (rs, rowNum) ->
                new ProgressSeries.ActivityRollUp(
                    rs.getObject("activity_id", UUID.class),
                    rs.getString("title"),
                    (Integer) rs.getObject("target_count"),
                    rs.getLong("completed_count")))
        .list();
  }
}
