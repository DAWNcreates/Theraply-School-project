package com.theraply.scheduling.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.billing.EntitlementService;
import com.theraply.billing.Feature;
import com.theraply.care.CareApi;
import com.theraply.identity.IdentityApi;
import com.theraply.identity.UserAccount;
import com.theraply.scheduling.AppointmentBooked;
import com.theraply.scheduling.AppointmentChanged;
import com.theraply.scheduling.AppointmentStatus;
import com.theraply.scheduling.domain.Appointment;
import com.theraply.scheduling.infra.AppointmentRepository;
import com.theraply.shared.error.ForbiddenException;
import com.theraply.shared.error.NotFoundException;
import com.theraply.shared.money.Money;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import com.theraply.therapists.TherapistsApi;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Booking, confirming, rescheduling and cancelling appointments (section 5.6).
 *
 * <p>Double booking is prevented by the database, not here. The checks in this class are about
 * giving a good answer — is this slot even offered, is it too late, does the patient have a care
 * relationship — while the exclusion constraint is what actually guarantees that two requests
 * arriving at once cannot both win. A constraint violation is therefore an expected outcome, not a
 * bug, and is turned into a 409 carrying alternative times.
 */
@Service
public class BookingService {

  private final AppointmentRepository appointments;
  private final AvailabilityService availability;
  private final CareApi care;
  private final TherapistsApi therapists;
  private final IdentityApi identity;
  private final AuditService audit;
  private final EntitlementService entitlements;
  private final ApplicationEventPublisher events;
  private final Clock clock;

  BookingService(
      AppointmentRepository appointments,
      AvailabilityService availability,
      CareApi care,
      TherapistsApi therapists,
      IdentityApi identity,
      AuditService audit,
      EntitlementService entitlements,
      ApplicationEventPublisher events,
      Clock clock) {
    this.appointments = appointments;
    this.availability = availability;
    this.care = care;
    this.therapists = therapists;
    this.identity = identity;
    this.audit = audit;
    this.entitlements = entitlements;
    this.events = events;
    this.clock = clock;
  }

  /**
   * Books a session.
   *
   * @throws com.theraply.shared.error.ApiException 409 when the slot is gone, 422 when it is not
   *     offered, too late, or there is no care relationship
   */
  @Transactional
  public Appointment book(
      UUID patientId, UUID therapistId, Instant startsAt, SessionFormat format) {
    requireCareRelationship(patientId, therapistId);
    // Section 5.14: entitlement gates sessions.
    entitlements.require(patientId, Feature.SESSIONS);
    Instant now = clock.instant();

    Duration minNotice =
        availability.policyOf(therapistId).minNotice(availability.properties().minNotice());
    if (startsAt.isBefore(now.plus(minNotice))) {
      throw SchedulingErrors.tooLateToBook(minNotice.toMinutes());
    }
    // A time the therapist never offers is a different problem from one that has been taken since
    // the patient loaded the page: the first is a mistake, the second deserves alternatives.
    if (!availability.isWithinPattern(therapistId, startsAt, format)) {
      throw SchedulingErrors.slotNotOffered();
    }
    if (!availability.isOffered(therapistId, startsAt, format)) {
      throw SchedulingErrors.slotTaken(
          availability.alternativesNear(therapistId, startsAt, format));
    }

    return insert(patientId, therapistId, startsAt, format, null, now);
  }

  /**
   * Writes the appointment, letting the database decide whether the slot was still free.
   *
   * <p>Package-private so series generation can reuse it: a recurring booking must be subject to
   * exactly the same conflict rules as a single one.
   */
  Appointment insert(
      UUID patientId,
      UUID therapistId,
      Instant startsAt,
      SessionFormat format,
      UUID seriesId,
      Instant now) {

    Duration length = availability.sessionLength(therapistId, format);
    Money price = priceOf(therapistId, format);
    boolean autoConfirm = availability.policyOf(therapistId).isAutoConfirm();

    Appointment appointment =
        new Appointment(
            patientId,
            therapistId,
            startsAt,
            startsAt.plus(length),
            zoneOf(patientId),
            format,
            price,
            autoConfirm,
            seriesId,
            now);

    Appointment saved = persist(appointment, therapistId, startsAt, format);

    audit.record(
        new AuditEntry(
            "APPOINTMENT_BOOKED",
            "APPOINTMENT",
            saved.getId().toString(),
            patientId,
            AuditOutcome.SUCCESS));
    events.publishEvent(
        new AppointmentBooked(
            saved.getId(),
            patientId,
            therapistId,
            saved.getStartsAt(),
            saved.getEndsAt(),
            format,
            saved.getStatus(),
            now));
    return saved;
  }

  /** A manual-accept therapist accepting a request. */
  @Transactional
  public Appointment confirm(UUID appointmentId, UUID actorId) {
    Appointment appointment = requireVisibleTo(appointmentId, actorId);
    if (!appointment.getTherapistId().equals(actorId)) {
      // Only the therapist accepts; a patient confirming their own request would defeat the point.
      throw new ForbiddenException();
    }
    Instant now = clock.instant();
    return apply(
        appointment, AppointmentStatus.CONFIRMED, actorId, null, () -> appointment.confirm(now));
  }

  /** Either party may cancel; the window is the therapist's policy or the platform default. */
  @Transactional
  public Appointment cancel(UUID appointmentId, UUID actorId, String reason) {
    Appointment appointment = requireVisibleTo(appointmentId, actorId);
    Instant now = clock.instant();

    Duration window =
        availability
            .policyOf(appointment.getTherapistId())
            .cancellationWindow(availability.properties().cancellationWindow());

    // The therapist may always cancel: they might be ill, and forcing them to attend would be
    // worse for the patient than a late cancellation.
    boolean isPatient = appointment.getPatientId().equals(actorId);
    if (isPatient && appointment.getStartsAt().isBefore(now.plus(window))) {
      throw SchedulingErrors.tooLateToCancel(window.toMinutes());
    }

    return apply(
        appointment,
        AppointmentStatus.CANCELLED,
        actorId,
        null,
        () -> appointment.cancel(actorId, reason, now));
  }

  /**
   * Moves an appointment. The old row is marked RESCHEDULED first and flushed, so it leaves the
   * exclusion constraint's window before the replacement is inserted — otherwise moving a session
   * by half an hour would collide with itself.
   */
  @Transactional
  public Appointment reschedule(UUID appointmentId, UUID actorId, Instant newStart) {
    Appointment original = requireVisibleTo(appointmentId, actorId);
    Instant now = clock.instant();

    int limit =
        availability
            .policyOf(original.getTherapistId())
            .maxReschedules(availability.properties().maxReschedules());
    if (original.getRescheduleCount() >= limit) {
      throw SchedulingErrors.rescheduleLimitReached(limit);
    }
    if (!availability.isOffered(original.getTherapistId(), newStart, original.getFormat())) {
      throw SchedulingErrors.slotNotOffered();
    }

    try {
      original.markRescheduled(now);
    } catch (IllegalStateException e) {
      throw SchedulingErrors.invalidAppointmentTransition(original.getStatus().name());
    }
    appointments.saveAndFlush(original);

    Appointment replacement =
        insert(
            original.getPatientId(),
            original.getTherapistId(),
            newStart,
            original.getFormat(),
            original.getSeriesId(),
            now);
    replacement.inheritRescheduleCount(original.getRescheduleCount());

    events.publishEvent(
        new AppointmentChanged(
            original.getId(),
            original.getPatientId(),
            original.getTherapistId(),
            AppointmentStatus.CONFIRMED,
            AppointmentStatus.RESCHEDULED,
            actorId,
            replacement.getId(),
            original.getStartsAt(),
            now));
    return replacement;
  }

  /** Therapist-only outcomes recorded after the session time has passed. */
  @Transactional
  public Appointment recordOutcome(UUID appointmentId, UUID actorId, AppointmentStatus outcome) {
    Appointment appointment = requireVisibleTo(appointmentId, actorId);
    if (!appointment.getTherapistId().equals(actorId)) {
      throw new ForbiddenException();
    }
    if (outcome != AppointmentStatus.COMPLETED && outcome != AppointmentStatus.NO_SHOW) {
      throw SchedulingErrors.invalidAppointmentTransition(appointment.getStatus().name());
    }
    Instant now = clock.instant();
    return apply(
        appointment,
        outcome,
        actorId,
        null,
        () -> {
          if (outcome == AppointmentStatus.COMPLETED) {
            appointment.complete(now);
          } else {
            appointment.markNoShow(now);
          }
        });
  }

  @Transactional(readOnly = true)
  public List<Appointment> forUser(UUID userId) {
    return appointments.findForUser(userId);
  }

  @Transactional(readOnly = true)
  public List<Appointment> inWindow(UUID userId, Instant from, Instant to) {
    return appointments.findInWindow(userId, from, to);
  }

  /** 404 rather than 403 when the appointment is not the caller's (IDOR). */
  @Transactional(readOnly = true)
  public Appointment requireVisibleTo(UUID appointmentId, UUID userId) {
    return appointments
        .findById(appointmentId)
        .filter(appointment -> appointment.involves(userId))
        .orElseThrow(NotFoundException::new);
  }

  private Appointment apply(
      Appointment appointment,
      AppointmentStatus target,
      UUID actorId,
      UUID replacedBy,
      Runnable transition) {

    AppointmentStatus from = appointment.getStatus();
    try {
      transition.run();
    } catch (IllegalStateException e) {
      throw SchedulingErrors.invalidAppointmentTransition(from.name());
    }
    appointments.save(appointment);

    audit.record(
        new AuditEntry(
            "APPOINTMENT_" + target.name(),
            "APPOINTMENT",
            appointment.getId().toString(),
            appointment.getPatientId(),
            AuditOutcome.SUCCESS));
    events.publishEvent(
        new AppointmentChanged(
            appointment.getId(),
            appointment.getPatientId(),
            appointment.getTherapistId(),
            from,
            target,
            actorId,
            replacedBy,
            appointment.getStartsAt(),
            clock.instant()));
    return appointment;
  }

  /**
   * The exclusion constraints decide the race. Two of them can fire: the therapist is double
   * booked, or the patient is. They are told apart by checking the patient's own calendar, because
   * Postgres reports only the constraint name and the message is not something to parse.
   */
  private Appointment persist(
      Appointment appointment, UUID therapistId, Instant startsAt, SessionFormat format) {
    try {
      return appointments.saveAndFlush(appointment);
    } catch (DataIntegrityViolationException e) {
      boolean patientBusy =
          !appointments
              .findOccupyingCalendar(
                  appointment.getPatientId(), appointment.getStartsAt(), appointment.getEndsAt())
              .isEmpty();
      if (patientBusy) {
        throw SchedulingErrors.patientBusy();
      }
      throw SchedulingErrors.slotTaken(
          availability.alternativesNear(therapistId, startsAt, format));
    }
  }

  private void requireCareRelationship(UUID patientId, UUID therapistId) {
    boolean active =
        care.activeRelationshipOf(patientId)
            .map(relationship -> relationship.therapistId().equals(therapistId))
            .orElse(false);
    if (!active) {
      throw SchedulingErrors.noCareRelationship();
    }
  }

  private Money priceOf(UUID therapistId, SessionFormat format) {
    return therapists.offeredSessions(therapistId).stream()
        .filter(offered -> offered.format() == format)
        .findFirst()
        .map(TherapistsApi.OfferedSession::price)
        .orElseThrow(SchedulingErrors::formatNotOffered);
  }

  private ZoneId zoneOf(UUID userId) {
    return identity.findAccount(userId).map(UserAccount::timeZone).orElse(ZoneOffset.UTC);
  }
}
