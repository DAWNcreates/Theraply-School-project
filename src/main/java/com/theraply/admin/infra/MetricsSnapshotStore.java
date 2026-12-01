package com.theraply.admin.infra;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Computes and stores one day's platform counts (section 5.16).
 *
 * <p>SQL rather than JPA on purpose: this reads across every module's tables, which is exactly what
 * no domain code is allowed to do. Keeping it in one file, in one place, makes that visible — and
 * every column it selects is a count. There is no query here that returns a row about a person.
 */
@Component
public class MetricsSnapshotStore {

  /**
   * One day, as stored. Nulls mean "no value", never "suppressed" — suppression is the API's job.
   */
  public record DailyMetrics(
      LocalDate date,
      int totalUsers,
      int totalPatients,
      int totalTherapists,
      int newUsers,
      int activeUsers,
      int activeCareRelationships,
      int appointmentsBooked,
      int appointmentsCompleted,
      int appointmentsCancelled,
      int appointmentsNoShow,
      Double averageSessionMinutes,
      int messagesSent,
      int conversationsActive,
      int journalEntriesWritten,
      int checkInsRecorded,
      int safetyIncidentsOpened,
      int moderationCasesOpened) {}

  private final JdbcClient jdbc;

  MetricsSnapshotStore(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** Recomputes one day from the live tables and replaces that day's row. */
  @Transactional
  public DailyMetrics computeAndStore(LocalDate date, Instant computedAt) {
    Instant from = date.atStartOfDay(ZoneOffset.UTC).toInstant();
    Instant to = date.plusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant();

    DailyMetrics metrics =
        new DailyMetrics(
            date,
            count("select count(*) from users where created_at < ?", to),
            count("select count(*) from users where role = 'PATIENT' and created_at < ?", to),
            count("select count(*) from users where role = 'THERAPIST' and created_at < ?", to),
            count("select count(*) from users where created_at >= ? and created_at < ?", from, to),
            // "Active" is deliberately behavioural rather than a login: someone who wrote, messaged
            // or was in a session that day. A session cookie is not a sign of anything.
            count(
                """
                select count(distinct actor_id) from audit_event
                 where occurred_at >= ? and occurred_at < ? and actor_id is not null
                """,
                from,
                to),
            count("select count(*) from care_relationship where status = 'ACTIVE'"),
            count(
                "select count(*) from appointment where created_at >= ? and created_at < ?",
                from,
                to),
            count(
                """
                select count(*) from appointment
                 where status = 'COMPLETED' and starts_at >= ? and starts_at < ?
                """,
                from,
                to),
            count(
                """
                select count(*) from appointment
                 where status = 'CANCELLED' and starts_at >= ? and starts_at < ?
                """,
                from,
                to),
            count(
                """
                select count(*) from appointment
                 where status = 'NO_SHOW' and starts_at >= ? and starts_at < ?
                """,
                from,
                to),
            averageSessionMinutes(from, to),
            count("select count(*) from message where sent_at >= ? and sent_at < ?", from, to),
            count(
                """
                select count(distinct conversation_id) from message
                 where sent_at >= ? and sent_at < ?
                """,
                from,
                to),
            count(
                "select count(*) from journal_entry where created_at >= ? and created_at < ?",
                from,
                to),
            count(
                "select count(*) from check_in where created_at >= ? and created_at < ?", from, to),
            count(
                "select count(*) from safety_incident where opened_at >= ? and opened_at < ?",
                from,
                to),
            count(
                "select count(*) from moderation_case where created_at >= ? and created_at < ?",
                from,
                to));

    jdbc.sql(
            """
            insert into daily_platform_metrics (
                metric_date, total_users, total_patients, total_therapists, new_users,
                active_users, active_care_relationships, appointments_booked,
                appointments_completed, appointments_cancelled, appointments_no_show,
                average_session_minutes, messages_sent, conversations_active,
                journal_entries_written, check_ins_recorded, safety_incidents_opened,
                moderation_cases_opened, computed_at)
            values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            on conflict (metric_date) do update set
                total_users = excluded.total_users,
                total_patients = excluded.total_patients,
                total_therapists = excluded.total_therapists,
                new_users = excluded.new_users,
                active_users = excluded.active_users,
                active_care_relationships = excluded.active_care_relationships,
                appointments_booked = excluded.appointments_booked,
                appointments_completed = excluded.appointments_completed,
                appointments_cancelled = excluded.appointments_cancelled,
                appointments_no_show = excluded.appointments_no_show,
                average_session_minutes = excluded.average_session_minutes,
                messages_sent = excluded.messages_sent,
                conversations_active = excluded.conversations_active,
                journal_entries_written = excluded.journal_entries_written,
                check_ins_recorded = excluded.check_ins_recorded,
                safety_incidents_opened = excluded.safety_incidents_opened,
                moderation_cases_opened = excluded.moderation_cases_opened,
                computed_at = excluded.computed_at
            """)
        .param(java.sql.Date.valueOf(date))
        .param(metrics.totalUsers())
        .param(metrics.totalPatients())
        .param(metrics.totalTherapists())
        .param(metrics.newUsers())
        .param(metrics.activeUsers())
        .param(metrics.activeCareRelationships())
        .param(metrics.appointmentsBooked())
        .param(metrics.appointmentsCompleted())
        .param(metrics.appointmentsCancelled())
        .param(metrics.appointmentsNoShow())
        .param(metrics.averageSessionMinutes())
        .param(metrics.messagesSent())
        .param(metrics.conversationsActive())
        .param(metrics.journalEntriesWritten())
        .param(metrics.checkInsRecorded())
        .param(metrics.safetyIncidentsOpened())
        .param(metrics.moderationCasesOpened())
        .param(Timestamp.from(computedAt))
        .update();

    return metrics;
  }

  /** Stored days in a range, oldest first. */
  @Transactional(readOnly = true)
  public List<DailyMetrics> between(LocalDate from, LocalDate to) {
    return jdbc.sql(
            """
            select * from daily_platform_metrics
             where metric_date >= ? and metric_date <= ?
             order by metric_date
            """)
        .param(java.sql.Date.valueOf(from))
        .param(java.sql.Date.valueOf(to))
        .query(
            (rs, rowNum) ->
                new DailyMetrics(
                    rs.getDate("metric_date").toLocalDate(),
                    rs.getInt("total_users"),
                    rs.getInt("total_patients"),
                    rs.getInt("total_therapists"),
                    rs.getInt("new_users"),
                    rs.getInt("active_users"),
                    rs.getInt("active_care_relationships"),
                    rs.getInt("appointments_booked"),
                    rs.getInt("appointments_completed"),
                    rs.getInt("appointments_cancelled"),
                    rs.getInt("appointments_no_show"),
                    rs.getObject("average_session_minutes") == null
                        ? null
                        : rs.getBigDecimal("average_session_minutes").doubleValue(),
                    rs.getInt("messages_sent"),
                    rs.getInt("conversations_active"),
                    rs.getInt("journal_entries_written"),
                    rs.getInt("check_ins_recorded"),
                    rs.getInt("safety_incidents_opened"),
                    rs.getInt("moderation_cases_opened")))
        .list();
  }

  /** One weekly cohort row: how many of that week's new accounts were active n weeks later. */
  public record RetentionPoint(LocalDate cohortWeek, int weeksSince, int cohortSize, int active) {}

  /** Recomputes the retention cohorts for the last {@code weeks} weeks. */
  @Transactional
  public List<RetentionPoint> computeRetention(LocalDate today, int weeks, Instant computedAt) {
    LocalDate earliest = today.minusWeeks(weeks);

    List<RetentionPoint> points =
        jdbc.sql(
                """
                with cohorts as (
                    select u.id,
                           cast(date_trunc('week', u.created_at at time zone 'UTC') as date)
                               as cohort_week
                      from users u
                     where u.created_at >= ?
                ),
                activity as (
                    select a.actor_id as id,
                           cast(date_trunc('week', a.occurred_at at time zone 'UTC') as date)
                               as active_week
                      from audit_event a
                     where a.occurred_at >= ? and a.actor_id is not null
                     group by 1, 2
                )
                select c.cohort_week,
                       cast((a.active_week - c.cohort_week) / 7 as int) as weeks_since,
                       count(distinct c.id) as active_users,
                       (select count(*) from cohorts c2 where c2.cohort_week = c.cohort_week)
                           as cohort_size
                  from cohorts c
                  join activity a on a.id = c.id
                 where a.active_week >= c.cohort_week
                 group by c.cohort_week, weeks_since
                 order by c.cohort_week, weeks_since
                """)
            .param(Timestamp.from(earliest.atStartOfDay(ZoneOffset.UTC).toInstant()))
            .param(Timestamp.from(earliest.atStartOfDay(ZoneOffset.UTC).toInstant()))
            .query(
                (rs, rowNum) ->
                    new RetentionPoint(
                        rs.getDate("cohort_week").toLocalDate(),
                        rs.getInt("weeks_since"),
                        rs.getInt("cohort_size"),
                        rs.getInt("active_users")))
            .list();

    for (RetentionPoint point : points) {
      jdbc.sql(
              """
              insert into weekly_retention_cohort (cohort_week, weeks_since, cohort_size,
                                                   active_users, computed_at)
              values (?, ?, ?, ?, ?)
              on conflict (cohort_week, weeks_since) do update set
                  cohort_size = excluded.cohort_size,
                  active_users = excluded.active_users,
                  computed_at = excluded.computed_at
              """)
          .param(java.sql.Date.valueOf(point.cohortWeek()))
          .param(point.weeksSince())
          .param(point.cohortSize())
          .param(point.active())
          .param(Timestamp.from(computedAt))
          .update();
    }
    return points;
  }

  /** Stored cohorts, most recent first. */
  @Transactional(readOnly = true)
  public List<RetentionPoint> retention(LocalDate since) {
    return jdbc.sql(
            """
            select cohort_week, weeks_since, cohort_size, active_users
              from weekly_retention_cohort
             where cohort_week >= ?
             order by cohort_week desc, weeks_since
            """)
        .param(java.sql.Date.valueOf(since))
        .query(
            (rs, rowNum) ->
                new RetentionPoint(
                    rs.getDate("cohort_week").toLocalDate(),
                    rs.getInt("weeks_since"),
                    rs.getInt("cohort_size"),
                    rs.getInt("active_users")))
        .list();
  }

  private int count(String sql, Instant... bounds) {
    var spec = jdbc.sql(sql);
    for (Instant bound : bounds) {
      spec = spec.param(Timestamp.from(bound));
    }
    Integer value = spec.query(Integer.class).single();
    return value == null ? 0 : value;
  }

  private Double averageSessionMinutes(Instant from, Instant to) {
    Map<String, Object> row =
        jdbc.sql(
                """
                select avg(duration_seconds) as average
                  from therapy_session
                 where status = 'COMPLETED' and ended_at >= ? and ended_at < ?
                """)
            .param(Timestamp.from(from))
            .param(Timestamp.from(to))
            .query()
            .singleRow();
    Object average = row.get("average");
    return average == null ? null : ((Number) average).doubleValue() / 60d;
  }
}
