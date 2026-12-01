package com.theraply.scheduling.domain;

import static org.assertj.core.api.Assertions.assertThat;

import com.theraply.scheduling.domain.SlotCalculator.Request;
import com.theraply.scheduling.domain.SlotCalculator.Slot;
import com.theraply.scheduling.domain.SlotCalculator.Window;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Slot computation, and above all its behaviour across daylight-saving changes (section 5.6).
 *
 * <p>The dates here are real transitions: the European Union moves on the last Sunday of March and
 * October, the United States on the second Sunday of March and the first of November, so the two
 * zones are out of step for several weeks each year. A therapist in Paris and a patient in New York
 * is exactly the case that breaks naive scheduling code.
 */
class SlotCalculatorTest {

  private static final ZoneId PARIS = ZoneId.of("Europe/Paris");
  private static final ZoneId NEW_YORK = ZoneId.of("America/New_York");
  private static final UUID THERAPIST = UUID.randomUUID();
  private static final Instant EPOCH = Instant.parse("2026-01-01T00:00:00Z");

  private final SlotCalculator calculator = new SlotCalculator();

  private static AvailabilityRule rule(
      DayOfWeek day, String start, String end, int slotMinutes, int bufferMinutes) {
    return new AvailabilityRule(
        THERAPIST,
        day,
        LocalTime.parse(start),
        LocalTime.parse(end),
        slotMinutes,
        bufferMinutes,
        Set.of(SessionFormat.VIDEO),
        null,
        null,
        EPOCH);
  }

  private Request request(
      ZoneId zone, LocalDate from, LocalDate to, int minutes, List<AvailabilityRule> rules) {
    return new Request(
        zone,
        from,
        to,
        SessionFormat.VIDEO,
        Duration.ofMinutes(minutes),
        rules,
        List.of(),
        List.of(),
        List.of(),
        null);
  }

  /** The local wall-clock times of the slots, in the therapist's zone. */
  private static List<String> localTimes(List<Slot> slots, ZoneId zone) {
    return slots.stream()
        .map(slot -> ZonedDateTime.ofInstant(slot.startsAt(), zone).toLocalTime().toString())
        .toList();
  }

  // --- the ordinary case ---

  @Test
  void aRuleIsWalkedInSlotPlusBufferSteps() {
    // 09:00-11:00, 50-minute sessions with a 10-minute gap: 09:00, 10:00, and then 11:00 would
    // finish at 11:50, past the end of the window.
    List<Slot> slots =
        calculator.slots(
            request(
                PARIS,
                LocalDate.of(2026, 6, 1),
                LocalDate.of(2026, 6, 1),
                50,
                List.of(rule(DayOfWeek.MONDAY, "09:00", "11:00", 50, 10))));

    assertThat(localTimes(slots, PARIS)).containsExactly("09:00", "10:00");
    assertThat(Duration.between(slots.getFirst().startsAt(), slots.getFirst().endsAt()))
        .isEqualTo(Duration.ofMinutes(50));
  }

  @Test
  void aSessionThatWouldOverrunTheWindowIsNotOffered() {
    List<Slot> slots =
        calculator.slots(
            request(
                PARIS,
                LocalDate.of(2026, 6, 1),
                LocalDate.of(2026, 6, 1),
                90,
                List.of(rule(DayOfWeek.MONDAY, "09:00", "10:00", 90, 0))));

    assertThat(slots).isEmpty();
  }

  @Test
  void aRuleOnlyAppliesToItsOwnDayOfWeek() {
    List<Slot> slots =
        calculator.slots(
            request(
                PARIS,
                LocalDate.of(2026, 6, 1),
                LocalDate.of(2026, 6, 7),
                60,
                List.of(rule(DayOfWeek.WEDNESDAY, "09:00", "11:00", 60, 0))));

    assertThat(slots).hasSize(2);
    assertThat(ZonedDateTime.ofInstant(slots.getFirst().startsAt(), PARIS).getDayOfWeek())
        .isEqualTo(DayOfWeek.WEDNESDAY);
  }

  @Test
  void aRuleOutsideItsValidityIsIgnored() {
    AvailabilityRule expired =
        new AvailabilityRule(
            THERAPIST,
            DayOfWeek.MONDAY,
            LocalTime.of(9, 0),
            LocalTime.of(11, 0),
            60,
            0,
            Set.of(SessionFormat.VIDEO),
            null,
            LocalDate.of(2026, 5, 1),
            EPOCH);

    assertThat(
            calculator.slots(
                request(
                    PARIS,
                    LocalDate.of(2026, 6, 1),
                    LocalDate.of(2026, 6, 1),
                    60,
                    List.of(expired))))
        .isEmpty();
  }

  @Test
  void aFormatTheRuleDoesNotOfferProducesNoSlots() {
    Request audio =
        new Request(
            PARIS,
            LocalDate.of(2026, 6, 1),
            LocalDate.of(2026, 6, 1),
            SessionFormat.AUDIO,
            Duration.ofMinutes(60),
            List.of(rule(DayOfWeek.MONDAY, "09:00", "11:00", 60, 0)),
            List.of(),
            List.of(),
            List.of(),
            null);

    assertThat(calculator.slots(audio)).isEmpty();
  }

  // --- daylight saving ---

  /**
   * The European Union springs forward on the last Sunday of March. On 29 March 2026 the local hour
   * 02:00–02:59 does not exist in Paris, so no slot may be offered inside it: an appointment at a
   * time that never happens is one neither party can attend.
   */
  @Test
  void theHourLostToASpringForwardIsSkippedRatherThanShifted() {
    List<Slot> slots =
        calculator.slots(
            request(
                PARIS,
                LocalDate.of(2026, 3, 29),
                LocalDate.of(2026, 3, 29),
                60,
                List.of(rule(DayOfWeek.SUNDAY, "00:00", "06:00", 60, 0))));

    assertThat(localTimes(slots, PARIS))
        .containsExactly("00:00", "01:00", "03:00", "04:00", "05:00");
    assertThat(localTimes(slots, PARIS)).doesNotContain("02:00");
  }

  /**
   * A weekly rule is written in local time, so it must keep its local meaning after the clocks
   * change even though the UTC instant moves by an hour. This is the property that breaks if rules
   * are stored as instants.
   */
  @Test
  void aWeeklyRuleKeepsItsLocalTimeAcrossASpringForward() {
    List<AvailabilityRule> rules = List.of(rule(DayOfWeek.MONDAY, "09:00", "10:00", 60, 0));

    Slot before =
        calculator
            .slots(request(PARIS, LocalDate.of(2026, 3, 23), LocalDate.of(2026, 3, 23), 60, rules))
            .getFirst();
    Slot after =
        calculator
            .slots(request(PARIS, LocalDate.of(2026, 3, 30), LocalDate.of(2026, 3, 30), 60, rules))
            .getFirst();

    assertThat(ZonedDateTime.ofInstant(before.startsAt(), PARIS).toLocalTime())
        .isEqualTo(LocalTime.of(9, 0));
    assertThat(ZonedDateTime.ofInstant(after.startsAt(), PARIS).toLocalTime())
        .isEqualTo(LocalTime.of(9, 0));

    // 09:00 Paris is 08:00 UTC in winter and 07:00 UTC in summer.
    assertThat(before.startsAt()).isEqualTo(Instant.parse("2026-03-23T08:00:00Z"));
    assertThat(after.startsAt()).isEqualTo(Instant.parse("2026-03-30T07:00:00Z"));
  }

  /**
   * Falling back repeats an hour. The earlier of the two offsets is used, which is what a person
   * reading their calendar expects, and — more importantly — the same slot is never offered twice.
   */
  @Test
  void theRepeatedHourOfAFallBackIsOfferedOnlyOnce() {
    List<Slot> slots =
        calculator.slots(
            request(
                PARIS,
                LocalDate.of(2026, 10, 25),
                LocalDate.of(2026, 10, 25),
                60,
                List.of(rule(DayOfWeek.SUNDAY, "00:00", "06:00", 60, 0))));

    assertThat(slots).hasSize(6);
    assertThat(slots.stream().map(Slot::startsAt).distinct()).hasSize(6);
    // 02:00 local resolves to the first pass, 00:00 UTC, not the repeat at 01:00 UTC.
    assertThat(slots.get(2).startsAt()).isEqualTo(Instant.parse("2026-10-25T00:00:00Z"));
  }

  /**
   * The two zones change on different dates, so for three weeks in March a Paris therapist's 15:00
   * is an hour earlier for a New York patient than it was the week before. The slot instants must
   * reflect that rather than assuming a fixed offset.
   */
  @Test
  void theOffsetBetweenParisAndNewYorkChangesDuringTheWeeksTheZonesAreOutOfStep() {
    List<AvailabilityRule> rules = List.of(rule(DayOfWeek.WEDNESDAY, "15:00", "16:00", 60, 0));

    // 11 March 2026: New York is already on summer time, Paris is not. Offset is 5 hours.
    Slot outOfStep =
        calculator
            .slots(request(PARIS, LocalDate.of(2026, 3, 11), LocalDate.of(2026, 3, 11), 60, rules))
            .getFirst();
    // 1 April 2026: both on summer time. Offset is back to 6 hours.
    Slot inStep =
        calculator
            .slots(request(PARIS, LocalDate.of(2026, 4, 1), LocalDate.of(2026, 4, 1), 60, rules))
            .getFirst();

    assertThat(ZonedDateTime.ofInstant(outOfStep.startsAt(), NEW_YORK).toLocalTime())
        .isEqualTo(LocalTime.of(10, 0));
    assertThat(ZonedDateTime.ofInstant(inStep.startsAt(), NEW_YORK).toLocalTime())
        .isEqualTo(LocalTime.of(9, 0));
  }

  @Test
  void aTherapistInNewYorkGetsSlotsInTheirOwnZone() {
    List<Slot> slots =
        calculator.slots(
            request(
                NEW_YORK,
                LocalDate.of(2026, 11, 1),
                LocalDate.of(2026, 11, 1),
                60,
                List.of(rule(DayOfWeek.SUNDAY, "00:00", "04:00", 60, 0))));

    // 1 November 2026 is the United States fall-back; four local hours, none duplicated.
    assertThat(slots).hasSize(4);
    assertThat(slots.stream().map(Slot::startsAt).distinct()).hasSize(4);
  }

  // --- subtraction ---

  @Test
  void aBlockedPeriodRemovesTheSlotsItTouches() {
    Request base =
        request(
            PARIS,
            LocalDate.of(2026, 6, 1),
            LocalDate.of(2026, 6, 1),
            60,
            List.of(rule(DayOfWeek.MONDAY, "09:00", "12:00", 60, 0)));

    Request withBlock =
        new Request(
            base.zone(),
            base.from(),
            base.to(),
            base.format(),
            base.sessionLength(),
            base.rules(),
            List.of(
                new Window(
                    Instant.parse("2026-06-01T08:30:00Z"), Instant.parse("2026-06-01T09:00:00Z"))),
            List.of(),
            List.of(),
            null);

    // 10:00 Paris is 08:00 UTC in summer, so the block covers the 10:00 slot only.
    assertThat(localTimes(calculator.slots(base), PARIS))
        .containsExactly("09:00", "10:00", "11:00");
    assertThat(localTimes(calculator.slots(withBlock), PARIS)).containsExactly("09:00", "11:00");
  }

  @Test
  void anExistingAppointmentRemovesItsSlot() {
    Request base =
        request(
            PARIS,
            LocalDate.of(2026, 6, 1),
            LocalDate.of(2026, 6, 1),
            60,
            List.of(rule(DayOfWeek.MONDAY, "09:00", "12:00", 60, 0)));

    Request withBooking =
        new Request(
            base.zone(),
            base.from(),
            base.to(),
            base.format(),
            base.sessionLength(),
            base.rules(),
            List.of(),
            List.of(),
            List.of(
                new Window(
                    Instant.parse("2026-06-01T07:00:00Z"), Instant.parse("2026-06-01T08:00:00Z"))),
            null);

    assertThat(localTimes(calculator.slots(withBooking), PARIS)).containsExactly("10:00", "11:00");
  }

  @Test
  void anExtraPeriodAddsSlotsOutsideTheWeeklyPattern() {
    // A Sunday, with no rule covering it at all.
    Request extras =
        new Request(
            PARIS,
            LocalDate.of(2026, 6, 7),
            LocalDate.of(2026, 6, 7),
            SessionFormat.VIDEO,
            Duration.ofMinutes(60),
            List.of(),
            List.of(),
            List.of(
                new Window(
                    Instant.parse("2026-06-07T08:00:00Z"), Instant.parse("2026-06-07T10:00:00Z"))),
            List.of(),
            null);

    assertThat(localTimes(calculator.slots(extras), PARIS)).containsExactly("10:00", "11:00");
  }

  @Test
  void slotsInsideTheMinimumNoticeWindowAreNotOffered() {
    Request base =
        request(
            PARIS,
            LocalDate.of(2026, 6, 1),
            LocalDate.of(2026, 6, 1),
            60,
            List.of(rule(DayOfWeek.MONDAY, "09:00", "12:00", 60, 0)));

    Request withNotice =
        new Request(
            base.zone(),
            base.from(),
            base.to(),
            base.format(),
            base.sessionLength(),
            base.rules(),
            List.of(),
            List.of(),
            List.of(),
            Instant.parse("2026-06-01T08:30:00Z"));

    assertThat(localTimes(calculator.slots(withNotice), PARIS)).containsExactly("11:00");
  }

  @Test
  void slotsComeBackInOrderAndWithoutDuplicates() {
    // Two overlapping rules on the same day would otherwise produce the same slot twice.
    List<Slot> slots =
        calculator.slots(
            request(
                PARIS,
                LocalDate.of(2026, 6, 1),
                LocalDate.of(2026, 6, 1),
                60,
                List.of(
                    rule(DayOfWeek.MONDAY, "09:00", "12:00", 60, 0),
                    rule(DayOfWeek.MONDAY, "10:00", "13:00", 60, 0))));

    assertThat(slots.stream().map(Slot::startsAt).distinct()).hasSize(slots.size());
    assertThat(slots).isSortedAccordingTo(java.util.Comparator.comparing(Slot::startsAt));
  }

  @Test
  void isOfferedAgreesWithTheSlotList() {
    Request base =
        request(
            PARIS,
            LocalDate.of(2026, 6, 1),
            LocalDate.of(2026, 6, 1),
            60,
            List.of(rule(DayOfWeek.MONDAY, "09:00", "12:00", 60, 0)));

    Instant offered = calculator.slots(base).getFirst().startsAt();

    assertThat(calculator.isOffered(base, offered)).isTrue();
    assertThat(calculator.isOffered(base, offered.plusSeconds(600))).isFalse();
  }
}
