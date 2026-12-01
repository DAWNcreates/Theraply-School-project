package com.theraply.ai.application;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.Period;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The patient's weekly pattern view (section 6.3).
 *
 * <p>Computed in SQL over the stored codes, not by asking a model to summarise. Two reasons: a
 * model asked "what patterns do you see" will find one whether or not it is there, and counting is
 * something a database does exactly. Nothing here reads a word of the entries themselves — the
 * controlled vocabulary is what makes that possible.
 */
@Service
public class InsightDashboardService {

  /**
   * One week for one patient.
   *
   * @param weekStart the Monday the week begins on, in UTC
   * @param entriesAnalysed how many entries contributed
   * @param emotions each feeling seen that week, with its average intensity
   * @param themes each topic seen that week, with how often
   */
  public record Week(
      LocalDate weekStart,
      int entriesAnalysed,
      List<EmotionSummary> emotions,
      List<ThemeSummary> themes) {}

  public record EmotionSummary(String emotion, int occurrences, double averageIntensity) {}

  public record ThemeSummary(String theme, int occurrences) {}

  /**
   * A theme that keeps coming back.
   *
   * @param weeks in how many distinct weeks it appeared
   */
  public record RecurringTheme(String theme, int occurrences, int weeks) {}

  private final JdbcClient jdbc;
  private final Clock clock;

  InsightDashboardService(JdbcClient jdbc, Clock clock) {
    this.jdbc = jdbc;
    this.clock = clock;
  }

  /** The last {@code weeks} weeks, most recent first. */
  @Transactional(readOnly = true)
  public List<Week> weekly(UUID patientId, int weeks) {
    Instant from =
        LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC)
            .minus(Period.ofWeeks(Math.max(1, weeks)))
            .atStartOfDay(ZoneOffset.UTC)
            .toInstant();

    List<LocalDate> weekStarts =
        jdbc.sql(
                """
                select distinct cast(date_trunc('week', i.created_at at time zone 'UTC') as date)
                       as week_start
                  from ai_insight i
                 where i.patient_id = ? and i.status = 'READY' and i.created_at >= ?
                 order by week_start desc
                """)
            .param(patientId)
            .param(java.sql.Timestamp.from(from))
            .query(LocalDate.class)
            .list();

    return weekStarts.stream().map(start -> week(patientId, start)).toList();
  }

  private Week week(UUID patientId, LocalDate weekStart) {
    Instant start = weekStart.atStartOfDay(ZoneOffset.UTC).toInstant();
    Instant end = weekStart.plusWeeks(1).atStartOfDay(ZoneOffset.UTC).toInstant();

    int entries =
        jdbc.sql(
                """
                select count(*) from ai_insight
                 where patient_id = ? and status = 'READY'
                   and created_at >= ? and created_at < ?
                """)
            .param(patientId)
            .param(java.sql.Timestamp.from(start))
            .param(java.sql.Timestamp.from(end))
            .query(Integer.class)
            .single();

    List<EmotionSummary> emotions =
        jdbc.sql(
                """
                select e.emotion, count(*) as occurrences, avg(e.intensity) as average
                  from ai_insight_emotion e
                  join ai_insight i on i.id = e.insight_id
                 where i.patient_id = ? and i.status = 'READY'
                   and i.created_at >= ? and i.created_at < ?
                 group by e.emotion
                 order by occurrences desc, e.emotion
                """)
            .param(patientId)
            .param(java.sql.Timestamp.from(start))
            .param(java.sql.Timestamp.from(end))
            .query(
                (rs, rowNum) ->
                    new EmotionSummary(
                        rs.getString("emotion"),
                        rs.getInt("occurrences"),
                        rs.getBigDecimal("average").doubleValue()))
            .list();

    List<ThemeSummary> themes =
        jdbc.sql(
                """
                select t.theme, count(*) as occurrences
                  from ai_insight_theme t
                  join ai_insight i on i.id = t.insight_id
                 where i.patient_id = ? and i.status = 'READY'
                   and i.created_at >= ? and i.created_at < ?
                 group by t.theme
                 order by occurrences desc, t.theme
                """)
            .param(patientId)
            .param(java.sql.Timestamp.from(start))
            .param(java.sql.Timestamp.from(end))
            .query(
                (rs, rowNum) -> new ThemeSummary(rs.getString("theme"), rs.getInt("occurrences")))
            .list();

    return new Week(weekStart, entries, emotions, themes);
  }

  /**
   * Themes that appear in more than one week.
   *
   * <p>"Recurring" here means exactly "seen in at least two different weeks", and the response says
   * so. It is a count, not a finding: what a repeated theme means about someone is not something
   * this platform is in a position to say.
   */
  @Transactional(readOnly = true)
  public List<RecurringTheme> recurringThemes(UUID patientId, int weeks) {
    Instant from =
        LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC)
            .minus(Period.ofWeeks(Math.max(1, weeks)))
            .atStartOfDay(ZoneOffset.UTC)
            .toInstant();

    return jdbc.sql(
            """
            select t.theme,
                   count(*) as occurrences,
                   count(distinct date_trunc('week', i.created_at at time zone 'UTC')) as weeks
              from ai_insight_theme t
              join ai_insight i on i.id = t.insight_id
             where i.patient_id = ? and i.status = 'READY' and i.created_at >= ?
             group by t.theme
            having count(distinct date_trunc('week', i.created_at at time zone 'UTC')) >= 2
             order by occurrences desc, t.theme
            """)
        .param(patientId)
        .param(java.sql.Timestamp.from(from))
        .query(
            (rs, rowNum) ->
                new RecurringTheme(
                    rs.getString("theme"), rs.getInt("occurrences"), rs.getInt("weeks")))
        .list();
  }
}
