package com.theraply.scheduling.domain;

import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * Turns weekly availability rules into concrete bookable slots: {@code rules − exceptions −
 * existing appointments} (section 5.6).
 *
 * <p>Pure, and deliberately so — every interesting bug in scheduling is a time-zone bug, and those
 * are only cheap to test when no database or clock is involved.
 *
 * <p>Rules are expressed in the therapist's local time ("Tuesdays, 09:00 to 17:00") and resolved
 * per date in their zone, so a rule keeps its human meaning across a daylight-saving change rather
 * than drifting by an hour. Two DST cases are handled explicitly: a local time that does not exist
 * on a spring-forward date is skipped rather than silently shifted, and on a fall-back date the
 * earlier of the two offsets is used, which is what {@link ZonedDateTime#of} does and what a person
 * reading a calendar expects.
 */
public final class SlotCalculator {

  /** One bookable opening, always returned as UTC instants. */
  public record Slot(Instant startsAt, Instant endsAt) {

    public boolean overlaps(Instant otherStart, Instant otherEnd) {
      return startsAt.isBefore(otherEnd) && otherStart.isBefore(endsAt);
    }
  }

  /** A period the therapist is not available, or an extra one they offered. */
  public record Window(Instant startsAt, Instant endsAt) {

    boolean covers(Slot slot) {
      return !slot.startsAt().isBefore(startsAt) && !slot.endsAt().isAfter(endsAt);
    }

    boolean overlaps(Slot slot) {
      return slot.overlaps(startsAt, endsAt);
    }
  }

  /**
   * Everything the calculation needs.
   *
   * @param zone the therapist's zone; rules are written in it
   * @param blocks periods the therapist made unavailable
   * @param extras periods offered outside the weekly pattern
   * @param busy appointments already occupying the calendar
   * @param notBefore slots starting earlier than this are dropped (minimum notice)
   */
  public record Request(
      ZoneId zone,
      LocalDate from,
      LocalDate to,
      SessionFormat format,
      Duration sessionLength,
      List<AvailabilityRule> rules,
      List<Window> blocks,
      List<Window> extras,
      List<Window> busy,
      Instant notBefore) {}

  /** The slots a patient may book, in order, with no duplicates. */
  public List<Slot> slots(Request request) {
    List<Slot> candidates = new ArrayList<>();

    for (LocalDate date = request.from(); !date.isAfter(request.to()); date = date.plusDays(1)) {
      for (AvailabilityRule rule : request.rules()) {
        if (rule.appliesOn(date, request.format())) {
          candidates.addAll(slotsFor(rule, date, request));
        }
      }
    }
    for (Window extra : request.extras()) {
      candidates.addAll(slotsIn(extra, request));
    }

    List<Slot> available = new ArrayList<>();
    for (Slot slot : candidates) {
      if (isBookable(slot, request) && !available.contains(slot)) {
        available.add(slot);
      }
    }
    available.sort(Comparator.comparing(Slot::startsAt));
    return List.copyOf(available);
  }

  /** Walks one rule across one date, stepping by the slot length plus the buffer. */
  private List<Slot> slotsFor(AvailabilityRule rule, LocalDate date, Request request) {
    List<Slot> slots = new ArrayList<>();
    Duration step = request.sessionLength().plus(Duration.ofMinutes(rule.getBufferMinutes()));

    LocalTime localStart = rule.getStartLocalTime();
    while (true) {
      LocalDateTime localEnd = LocalDateTime.of(date, localStart).plus(request.sessionLength());
      // The session must finish inside the rule's window, on the same day.
      if (!localEnd.toLocalDate().equals(date)
          || localEnd.toLocalTime().isAfter(rule.getEndLocalTime())) {
        break;
      }

      resolve(date, localStart, request.zone())
          .ifPresent(start -> slots.add(new Slot(start, start.plus(request.sessionLength()))));

      LocalDateTime next = LocalDateTime.of(date, localStart).plus(step);
      if (!next.toLocalDate().equals(date)) {
        break;
      }
      localStart = next.toLocalTime();
    }
    return slots;
  }

  /** An EXTRA window is offered as back-to-back sessions with no buffer. */
  private List<Slot> slotsIn(Window extra, Request request) {
    List<Slot> slots = new ArrayList<>();
    Instant start = extra.startsAt();
    while (!start.plus(request.sessionLength()).isAfter(extra.endsAt())) {
      slots.add(new Slot(start, start.plus(request.sessionLength())));
      start = start.plus(request.sessionLength());
    }
    return slots;
  }

  /**
   * Resolves a local date and time in a zone, or nothing when that local time does not exist —
   * which is what happens for an hour on every spring-forward date. Offering a slot at a time that
   * never occurs would produce an appointment neither party could attend.
   */
  private static java.util.Optional<Instant> resolve(LocalDate date, LocalTime time, ZoneId zone) {
    LocalDateTime local = LocalDateTime.of(date, time);
    ZonedDateTime zoned = local.atZone(zone);
    if (!zoned.toLocalTime().equals(time)) {
      return java.util.Optional.empty();
    }
    return java.util.Optional.of(zoned.toInstant());
  }

  private static boolean isBookable(Slot slot, Request request) {
    if (request.notBefore() != null && slot.startsAt().isBefore(request.notBefore())) {
      return false;
    }
    for (Window block : request.blocks()) {
      if (block.overlaps(slot)) {
        return false;
      }
    }
    for (Window busy : request.busy()) {
      if (busy.overlaps(slot)) {
        return false;
      }
    }
    return true;
  }

  /** Whether a specific proposed time is one the rules actually offer. */
  public boolean isOffered(Request request, Instant startsAt) {
    Slot proposed = new Slot(startsAt, startsAt.plus(request.sessionLength()));
    if (request.extras().stream().anyMatch(extra -> extra.covers(proposed))) {
      return isBookable(proposed, request);
    }
    return slots(request).contains(proposed);
  }
}
