package com.theraply.scheduling.application;

import com.theraply.identity.IdentityApi;
import com.theraply.identity.UserAccount;
import com.theraply.scheduling.domain.AppointmentSeries;
import com.theraply.scheduling.domain.AvailabilityException;
import com.theraply.scheduling.domain.AvailabilityRule;
import com.theraply.scheduling.domain.BookingPolicy;
import com.theraply.scheduling.domain.SlotCalculator;
import com.theraply.scheduling.infra.AppointmentRepository;
import com.theraply.scheduling.infra.AvailabilityExceptionRepository;
import com.theraply.scheduling.infra.AvailabilityRuleRepository;
import com.theraply.scheduling.infra.BookingPolicyRepository;
import com.theraply.shared.error.NotFoundException;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import com.theraply.therapists.TherapistsApi;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Availability rules, exceptions and the slots they produce (section 5.6).
 *
 * <p>Slot computation is delegated to {@link SlotCalculator}; what happens here is gathering the
 * inputs — the therapist's zone, their rules, their blocked and extra periods, and everything
 * already on their calendar.
 */
@Service
public class AvailabilityService {

  /** One weekly window as the API accepts it. */
  public record RuleInput(
      java.time.DayOfWeek dayOfWeek,
      java.time.LocalTime startLocalTime,
      java.time.LocalTime endLocalTime,
      int slotMinutes,
      int bufferMinutes,
      java.util.Set<SessionFormat> formats,
      LocalDate validFrom,
      LocalDate validTo) {}

  private final AvailabilityRuleRepository rules;
  private final AvailabilityExceptionRepository exceptions;
  private final AppointmentRepository appointments;
  private final BookingPolicyRepository policies;
  private final TherapistsApi therapists;
  private final IdentityApi identity;
  private final SchedulingProperties properties;
  private final SlotCalculator calculator = new SlotCalculator();
  private final Clock clock;

  AvailabilityService(
      AvailabilityRuleRepository rules,
      AvailabilityExceptionRepository exceptions,
      AppointmentRepository appointments,
      BookingPolicyRepository policies,
      TherapistsApi therapists,
      IdentityApi identity,
      SchedulingProperties properties,
      Clock clock) {
    this.rules = rules;
    this.exceptions = exceptions;
    this.appointments = appointments;
    this.policies = policies;
    this.therapists = therapists;
    this.identity = identity;
    this.properties = properties;
    this.clock = clock;
  }

  // --- rules and exceptions ---

  @Transactional(readOnly = true)
  public List<AvailabilityRule> rulesOf(UUID therapistId) {
    return rules.findByTherapistIdOrderByDayOfWeekAscStartLocalTimeAsc(therapistId);
  }

  /** Replaces the whole weekly pattern; partial edits would make overlaps hard to reason about. */
  @Transactional
  public List<AvailabilityRule> replaceRules(UUID therapistId, List<RuleInput> inputs) {
    Instant now = clock.instant();
    rules.deleteByTherapistId(therapistId);
    // Existing rows must go before the new ones are written, or a unique-ish read would see both.
    rules.flush();

    List<AvailabilityRule> saved =
        inputs.stream()
            .map(
                input ->
                    new AvailabilityRule(
                        therapistId,
                        input.dayOfWeek(),
                        input.startLocalTime(),
                        input.endLocalTime(),
                        input.slotMinutes(),
                        input.bufferMinutes(),
                        input.formats(),
                        input.validFrom(),
                        input.validTo(),
                        now))
            .toList();
    return rules.saveAll(saved);
  }

  @Transactional
  public AvailabilityException addException(
      UUID therapistId,
      Instant startsAt,
      Instant endsAt,
      AvailabilityException.Kind kind,
      String note) {
    return exceptions.save(
        new AvailabilityException(therapistId, startsAt, endsAt, kind, note, clock.instant()));
  }

  @Transactional(readOnly = true)
  public List<AvailabilityException> exceptionsOf(UUID therapistId) {
    return exceptions.findByTherapistIdOrderByStartsAtAsc(therapistId);
  }

  /** 404 rather than 403 when the exception belongs to another therapist (IDOR). */
  @Transactional
  public void removeException(UUID therapistId, UUID exceptionId) {
    AvailabilityException found =
        exceptions
            .findById(exceptionId)
            .filter(exception -> exception.getTherapistId().equals(therapistId))
            .orElseThrow(NotFoundException::new);
    exceptions.delete(found);
  }

  // --- booking policy ---

  @Transactional
  public BookingPolicy policyOf(UUID therapistId) {
    return policies
        .findById(therapistId)
        .orElseGet(() -> policies.save(new BookingPolicy(therapistId, clock.instant())));
  }

  @Transactional
  public BookingPolicy updatePolicy(
      UUID therapistId,
      boolean autoConfirm,
      Integer minNoticeMinutes,
      Integer cancellationWindowMinutes,
      Integer maxReschedules) {
    BookingPolicy policy = policyOf(therapistId);
    policy.update(
        autoConfirm, minNoticeMinutes, cancellationWindowMinutes, maxReschedules, clock.instant());
    return policies.save(policy);
  }

  // --- slots ---

  /**
   * Bookable openings for a therapist between two dates, as UTC instants.
   *
   * @throws com.theraply.shared.error.ApiException 422 when the window is wider than configured, or
   *     the therapist does not offer that format
   */
  @Transactional(readOnly = true)
  public List<SlotCalculator.Slot> slots(
      UUID therapistId, LocalDate from, LocalDate to, SessionFormat format) {

    if (ChronoUnit.DAYS.between(from, to) > properties.maxSlotDays()) {
      throw SchedulingErrors.windowTooWide(properties.maxSlotDays());
    }
    return calculator.slots(request(therapistId, from, to, format));
  }

  /** Whether a specific instant is actually on offer — the check booking makes before inserting. */
  @Transactional(readOnly = true)
  public boolean isOffered(UUID therapistId, Instant startsAt, SessionFormat format) {
    LocalDate date = LocalDate.ofInstant(startsAt, zoneOf(therapistId));
    return calculator.isOffered(
        request(therapistId, date.minusDays(1), date.plusDays(1), format, true), startsAt);
  }

  /**
   * Whether the therapist's rules put a session at this time at all, ignoring what is already
   * booked.
   *
   * <p>Booking needs the distinction: a time the therapist never offers is the patient's mistake
   * (422), while a time that was offered and has since been taken is a conflict worth answering
   * with alternatives (409). Collapsing the two would tell a patient whose slot was booked a minute
   * earlier that the therapist does not work then, which is both wrong and unhelpful.
   */
  @Transactional(readOnly = true)
  public boolean isWithinPattern(UUID therapistId, Instant startsAt, SessionFormat format) {
    LocalDate date = LocalDate.ofInstant(startsAt, zoneOf(therapistId));
    return calculator.isOffered(
        request(therapistId, date.minusDays(1), date.plusDays(1), format, false), startsAt);
  }

  /** Alternatives to offer when a slot turns out to be taken. */
  @Transactional(readOnly = true)
  public List<Instant> alternativesNear(UUID therapistId, Instant wanted, SessionFormat format) {
    LocalDate date = LocalDate.ofInstant(wanted, zoneOf(therapistId));
    return calculator.slots(request(therapistId, date, date.plusDays(7), format)).stream()
        .map(SlotCalculator.Slot::startsAt)
        .filter(start -> !start.equals(wanted))
        .limit(5)
        .toList();
  }

  /** How long a session of this format runs with this therapist. */
  @Transactional(readOnly = true)
  public Duration sessionLength(UUID therapistId, SessionFormat format) {
    return therapists.offeredSessions(therapistId).stream()
        .filter(offered -> offered.format() == format)
        .findFirst()
        .map(offered -> Duration.ofMinutes(offered.durationMinutes()))
        .orElseThrow(SchedulingErrors::formatNotOffered);
  }

  /**
   * The therapist's own zone, which is what their rules are written in. Falls back to UTC when the
   * account has none, so a missing zone produces a defensible schedule rather than an exception.
   */
  @Transactional(readOnly = true)
  public ZoneId zoneOf(UUID therapistId) {
    return identity.findAccount(therapistId).map(UserAccount::timeZone).orElse(ZoneOffset.UTC);
  }

  /** The furthest ahead anything may be booked. */
  public LocalDate horizon() {
    return LocalDate.ofInstant(clock.instant().plus(properties.bookingHorizon()), ZoneOffset.UTC);
  }

  public SchedulingProperties properties() {
    return properties;
  }

  private SlotCalculator.Request request(
      UUID therapistId, LocalDate from, LocalDate to, SessionFormat format) {
    return request(therapistId, from, to, format, true);
  }

  /**
   * @param excludeBooked false to see the rules as published, ignoring what is already taken
   */
  private SlotCalculator.Request request(
      UUID therapistId, LocalDate from, LocalDate to, SessionFormat format, boolean excludeBooked) {

    ZoneId zone = zoneOf(therapistId);
    Duration length = sessionLength(therapistId, format);

    // A day either side, so a session starting late on the last local day is still considered.
    Instant windowStart = from.minusDays(1).atStartOfDay(zone).toInstant();
    Instant windowEnd = to.plusDays(2).atStartOfDay(zone).toInstant();

    List<AvailabilityException> relevant =
        exceptions.findOverlapping(therapistId, windowStart, windowEnd);

    List<SlotCalculator.Window> blocks =
        relevant.stream()
            .filter(exception -> exception.getKind() == AvailabilityException.Kind.BLOCK)
            .map(
                exception ->
                    new SlotCalculator.Window(exception.getStartsAt(), exception.getEndsAt()))
            .toList();
    List<SlotCalculator.Window> extras =
        relevant.stream()
            .filter(exception -> exception.getKind() == AvailabilityException.Kind.EXTRA)
            .map(
                exception ->
                    new SlotCalculator.Window(exception.getStartsAt(), exception.getEndsAt()))
            .toList();

    List<SlotCalculator.Window> busy =
        excludeBooked
            ? appointments.findOccupyingCalendar(therapistId, windowStart, windowEnd).stream()
                .map(
                    appointment ->
                        new SlotCalculator.Window(
                            appointment.getStartsAt(), appointment.getEndsAt()))
                .toList()
            : List.of();

    Instant notBefore =
        clock.instant().plus(policyOf(therapistId).minNotice(properties.minNotice()));

    return new SlotCalculator.Request(
        zone, from, to, format, length, rulesOf(therapistId), blocks, extras, busy, notBefore);
  }

  /** Occurrence instants a series calls for, bounded by the booking horizon. */
  public List<Instant> occurrencesOf(AppointmentSeries series) {
    return series.occurrencesUntil(horizon());
  }
}
