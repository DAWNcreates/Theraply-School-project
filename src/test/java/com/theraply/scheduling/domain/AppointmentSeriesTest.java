package com.theraply.scheduling.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Recurrence generation, including what happens when the clocks change mid-series. */
class AppointmentSeriesTest {

  private static final ZoneId PARIS = ZoneId.of("Europe/Paris");
  private static final UUID PATIENT = UUID.randomUUID();
  private static final UUID THERAPIST = UUID.randomUUID();
  private static final Instant NOW = Instant.parse("2026-01-01T00:00:00Z");

  private static AppointmentSeries series(
      AppointmentSeries.Frequency frequency,
      LocalDate startDate,
      LocalTime localTime,
      LocalDate until,
      Integer occurrences) {
    return new AppointmentSeries(
        PATIENT,
        THERAPIST,
        frequency,
        startDate,
        localTime,
        PARIS,
        SessionFormat.VIDEO,
        until,
        occurrences,
        NOW);
  }

  @Test
  void aWeeklySeriesGeneratesOneOccurrencePerWeek() {
    List<Instant> starts =
        series(
                AppointmentSeries.Frequency.WEEKLY,
                LocalDate.of(2026, 6, 2),
                LocalTime.of(18, 0),
                null,
                4)
            .occurrencesUntil(LocalDate.of(2026, 12, 31));

    assertThat(starts).hasSize(4);
    assertThat(starts.getFirst()).isEqualTo(Instant.parse("2026-06-02T16:00:00Z"));
    assertThat(java.time.Duration.between(starts.get(0), starts.get(1)).toDays()).isEqualTo(7);
  }

  @Test
  void aBiweeklySeriesSkipsAWeek() {
    List<Instant> starts =
        series(
                AppointmentSeries.Frequency.BIWEEKLY,
                LocalDate.of(2026, 6, 2),
                LocalTime.of(18, 0),
                null,
                3)
            .occurrencesUntil(LocalDate.of(2026, 12, 31));

    assertThat(java.time.Duration.between(starts.get(0), starts.get(1)).toDays()).isEqualTo(14);
    assertThat(starts).hasSize(3);
  }

  @Test
  void anEndDateStopsTheSeries() {
    List<Instant> starts =
        series(
                AppointmentSeries.Frequency.WEEKLY,
                LocalDate.of(2026, 6, 2),
                LocalTime.of(18, 0),
                LocalDate.of(2026, 6, 20),
                null)
            .occurrencesUntil(LocalDate.of(2026, 12, 31));

    // 2, 9 and 16 June; the 23rd is past the end date.
    assertThat(starts).hasSize(3);
  }

  @Test
  void theHorizonBoundsAnOpenEndedSeries() {
    List<Instant> starts =
        series(
                AppointmentSeries.Frequency.WEEKLY,
                LocalDate.of(2026, 6, 2),
                LocalTime.of(18, 0),
                LocalDate.of(2030, 1, 1),
                null)
            .occurrencesUntil(LocalDate.of(2026, 6, 30));

    assertThat(starts).hasSize(5);
  }

  /** The point of storing a local time and a zone rather than an interval. */
  @Test
  void anEveningSeriesStaysAtTheSameLocalTimeAcrossADaylightSavingChange() {
    List<Instant> starts =
        series(
                AppointmentSeries.Frequency.WEEKLY,
                LocalDate.of(2026, 10, 19),
                LocalTime.of(18, 0),
                null,
                3)
            .occurrencesUntil(LocalDate.of(2026, 12, 31));

    // 25 October 2026 is the European fall-back, so the second and third fall either side of it.
    assertThat(starts)
        .containsExactly(
            Instant.parse("2026-10-19T16:00:00Z"),
            Instant.parse("2026-10-26T17:00:00Z"),
            Instant.parse("2026-11-02T17:00:00Z"));

    for (Instant start : starts) {
      assertThat(ZonedDateTime.ofInstant(start, PARIS).toLocalTime())
          .isEqualTo(LocalTime.of(18, 0));
    }
  }

  /**
   * A series at 02:30 starting the week before a spring-forward loses one occurrence entirely: that
   * local time does not exist on the transition date. It is skipped rather than shifted, and still
   * counts against the occurrence limit, so "three sessions" does not quietly become four weeks.
   */
  @Test
  void anOccurrenceOnANonExistentLocalTimeIsSkippedAndStillCounted() {
    List<Instant> starts =
        series(
                AppointmentSeries.Frequency.WEEKLY,
                LocalDate.of(2026, 3, 22),
                LocalTime.of(2, 30),
                null,
                3)
            .occurrencesUntil(LocalDate.of(2026, 12, 31));

    // 22 March, then 29 March (does not exist, skipped), then 5 April.
    assertThat(starts)
        .containsExactly(
            Instant.parse("2026-03-22T01:30:00Z"), Instant.parse("2026-04-05T00:30:00Z"));
  }

  @Test
  void aSeriesNeedsAnEndDateOrACount() {
    assertThatThrownBy(
            () ->
                series(
                    AppointmentSeries.Frequency.WEEKLY,
                    LocalDate.of(2026, 6, 2),
                    LocalTime.of(18, 0),
                    null,
                    null))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void endingMarksTheSeriesEnded() {
    AppointmentSeries found =
        series(
            AppointmentSeries.Frequency.WEEKLY,
            LocalDate.of(2026, 6, 2),
            LocalTime.of(18, 0),
            null,
            4);

    found.end(NOW);

    assertThat(found.getStatus()).isEqualTo(AppointmentSeries.Status.ENDED);
  }
}
