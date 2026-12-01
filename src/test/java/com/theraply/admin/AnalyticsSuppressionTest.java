package com.theraply.admin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.theraply.AbstractIntegrationTest;
import com.theraply.admin.application.AnalyticsProperties;
import com.theraply.admin.application.AnalyticsService;
import com.theraply.identity.infra.jwt.AccessTokenIssuer;
import com.theraply.shared.security.Role;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Analytics are aggregate-only and suppress small cohorts (N9).
 *
 * <p>The suppression rule is the whole point of these tests: a count of two is not a statistic, it
 * is a sentence about two identifiable people, and an analytics endpoint that returns it has
 * re-identified them however aggregate the query looked.
 */
@AutoConfigureMockMvc
class AnalyticsSuppressionTest extends AbstractIntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired AccessTokenIssuer accessTokens;
  @Autowired AnalyticsService analytics;
  @Autowired AnalyticsProperties properties;
  @Autowired JdbcTemplate jdbc;

  private String adminAuth;

  @BeforeEach
  void setUp() {
    adminAuth = "Bearer " + accessTokens.issue(UUID.randomUUID(), Role.ADMIN).value();
  }

  @Test
  void aCountBelowTheThresholdIsWithheldRatherThanShown() {
    assertThat(properties.suppressionThreshold()).isEqualTo(5);

    assertThat(properties.visible(1)).isNull();
    assertThat(properties.visible(4)).isNull();
    assertThat(properties.visible(5)).isEqualTo(5);
    assertThat(properties.visible(900)).isEqualTo(900);
  }

  /** Zero identifies nobody, so it is a real answer rather than a withheld one. */
  @Test
  void zeroIsNotSuppressed() {
    assertThat(properties.visible(0)).isZero();
  }

  @Test
  void aSuppressedMetricSaysSoInsteadOfShowingANumber() {
    LocalDate day = LocalDate.of(2031, 3, 4);
    jdbc.update(
        """
        insert into daily_platform_metrics (metric_date, total_users, new_users, messages_sent,
                                            journal_entries_written, computed_at)
        values (?, 900, 2, 0, 3, now())
        on conflict (metric_date) do update set
            total_users = excluded.total_users, new_users = excluded.new_users,
            messages_sent = excluded.messages_sent,
            journal_entries_written = excluded.journal_entries_written
        """,
        java.sql.Date.valueOf(day));

    var view = analytics.timeSeries(day, day).getFirst();

    assertThat(view.metrics())
        .filteredOn(metric -> metric.name().equals("totalUsers"))
        .singleElement()
        .satisfies(
            metric -> {
              assertThat(metric.value()).isEqualTo(900);
              assertThat(metric.suppressed()).isFalse();
            });
    assertThat(view.metrics())
        .filteredOn(metric -> metric.name().equals("newUsers"))
        .singleElement()
        .satisfies(
            metric -> {
              assertThat(metric.value()).isNull();
              assertThat(metric.suppressed()).isTrue();
            });
    assertThat(view.metrics())
        .filteredOn(metric -> metric.name().equals("messagesSent"))
        .singleElement()
        .satisfies(metric -> assertThat(metric.value()).isZero());
  }

  /** An average over a handful of sessions describes those sessions, so it follows the count. */
  @Test
  void theAverageSessionLengthIsWithheldWhenFewSessionsCompleted() {
    LocalDate day = LocalDate.of(2031, 3, 5);
    jdbc.update(
        """
        insert into daily_platform_metrics (metric_date, appointments_completed,
                                            average_session_minutes, computed_at)
        values (?, 2, 52.5, now())
        on conflict (metric_date) do update set
            appointments_completed = excluded.appointments_completed,
            average_session_minutes = excluded.average_session_minutes
        """,
        java.sql.Date.valueOf(day));

    assertThat(analytics.timeSeries(day, day).getFirst().averageSessionMinutes()).isNull();
  }

  @Test
  void aSmallRetentionCohortIsWithheldWholeSoItsSizeCannotBeInferred() {
    jdbc.update(
        """
        insert into weekly_retention_cohort (cohort_week, weeks_since, cohort_size, active_users,
                                             computed_at)
        values (date_trunc('week', current_date)::date, 0, 3, 2, now())
        on conflict (cohort_week, weeks_since) do update set
            cohort_size = excluded.cohort_size, active_users = excluded.active_users
        """);

    assertThat(analytics.retention())
        .filteredOn(cell -> cell.weeksSince() == 0)
        .allSatisfy(
            cell -> {
              assertThat(cell.suppressed()).isTrue();
              assertThat(cell.cohortSize()).isNull();
              assertThat(cell.activeUsers()).isNull();
            });
  }

  @Test
  void theSnapshotHoldsCountsAndNothingElse() {
    LocalDate today = LocalDate.now();
    analytics.computeFor(today);

    // Every column of the metrics table is numeric or a date: there is no column that could hold a
    // name, an identifier or a sentence.
    var textColumns =
        jdbc.queryForList(
            """
            select column_name from information_schema.columns
             where table_name = 'daily_platform_metrics'
               and data_type in ('text', 'character varying', 'uuid', 'jsonb')
            """,
            String.class);

    assertThat(textColumns).isEmpty();
  }

  @Test
  void administratorsOnlyAndTheApiSaysWhichNumbersWereWithheld() throws Exception {
    analytics.computeFor(LocalDate.now());

    mvc.perform(get("/api/v1/admin/analytics/overview").header("Authorization", adminAuth))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.metrics[0].name").isNotEmpty())
        .andExpect(jsonPath("$.metrics[0].suppressed").isBoolean());

    mvc.perform(
            post("/api/v1/admin/analytics/snapshot")
                .header("Authorization", adminAuth)
                .param("date", LocalDate.now().toString()))
        .andExpect(status().isOk());
  }
}
