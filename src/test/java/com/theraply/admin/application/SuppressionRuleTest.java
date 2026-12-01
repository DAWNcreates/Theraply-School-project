package com.theraply.admin.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.theraply.admin.infra.MetricsSnapshotStore;
import com.theraply.admin.infra.MetricsSnapshotStore.RetentionPoint;
import io.qameta.allure.TmsLink;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** N9 small-cohort suppression at k = 5, boundary values (TC-UNIT-ADM-001). */
@TmsLink("TC-UNIT-ADM-001")
@DisplayName("TC-UNIT-ADM-001 Small-cohort suppression rule (k = 5)")
class SuppressionRuleTest {

  private final AnalyticsProperties properties = new AnalyticsProperties(5, 8);

  @ParameterizedTest(name = "count {0} → visible = {1}")
  @CsvSource({"0, true", "1, false", "4, false", "5, true", "6, true"})
  @DisplayName("TC-UNIT-ADM-001 zero is shown, 1 to 4 are withheld, 5 and above are shown")
  void boundaries(int count, boolean visible) {
    Integer shown = properties.visible(count);
    if (visible) {
      assertThat(shown).isEqualTo(count);
    } else {
      assertThat(shown).isNull();
    }
  }

  @Test
  @DisplayName("TC-UNIT-ADM-001 a cohort of 4 is withheld whole, never only in part")
  void smallCohortWithheldWhole() {
    MetricsSnapshotStore store = mock(MetricsSnapshotStore.class);
    LocalDate week = LocalDate.parse("2026-09-07");
    when(store.retention(any()))
        .thenReturn(
            List.of(
                new RetentionPoint(week, 0, 4, 4),
                new RetentionPoint(week, 1, 4, 3),
                new RetentionPoint(week.plusWeeks(1), 0, 12, 7)));
    AnalyticsService service =
        new AnalyticsService(
            store, properties, Clock.fixed(Instant.parse("2026-10-18T00:00:00Z"), ZoneOffset.UTC));

    List<AnalyticsService.RetentionCell> cells = service.retention();

    assertThat(cells.subList(0, 2))
        .allSatisfy(
            cell -> {
              assertThat(cell.suppressed()).isTrue();
              assertThat(cell.cohortSize()).isNull();
              assertThat(cell.activeUsers()).isNull();
            });
    assertThat(cells.get(2).suppressed()).isFalse();
    assertThat(cells.get(2).cohortSize()).isEqualTo(12);
    assertThat(cells.get(2).activeUsers()).isEqualTo(7);
  }
}
