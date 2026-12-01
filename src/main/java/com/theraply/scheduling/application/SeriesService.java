package com.theraply.scheduling.application;

import com.theraply.care.CareApi;
import com.theraply.scheduling.domain.Appointment;
import com.theraply.scheduling.domain.AppointmentSeries;
import com.theraply.scheduling.infra.AppointmentRepository;
import com.theraply.scheduling.infra.AppointmentSeriesRepository;
import com.theraply.shared.error.NotFoundException;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Recurring appointments (section 5.6).
 *
 * <p>Occurrences that clash with something already on the calendar are skipped and reported rather
 * than failing the whole series: a patient asking for ten Tuesdays should get the nine that are
 * free and be told which one was not, not an error telling them to try again.
 */
@Service
public class SeriesService {

  /**
   * What creating a series actually produced.
   *
   * @param skipped occurrence times that clashed and were not booked
   */
  public record SeriesResult(
      AppointmentSeries series, List<Appointment> booked, List<Instant> skipped) {}

  private final AppointmentSeriesRepository series;
  private final AppointmentRepository appointments;
  private final BookingService booking;
  private final AvailabilityService availability;
  private final CareApi care;
  private final Clock clock;

  SeriesService(
      AppointmentSeriesRepository series,
      AppointmentRepository appointments,
      BookingService booking,
      AvailabilityService availability,
      CareApi care,
      Clock clock) {
    this.series = series;
    this.appointments = appointments;
    this.booking = booking;
    this.availability = availability;
    this.care = care;
    this.clock = clock;
  }

  @Transactional
  public SeriesResult create(
      UUID patientId,
      UUID therapistId,
      AppointmentSeries.Frequency frequency,
      LocalDate startDate,
      LocalTime localTime,
      ZoneId zone,
      SessionFormat format,
      LocalDate untilDate,
      Integer occurrences) {

    boolean active =
        care.activeRelationshipOf(patientId)
            .map(relationship -> relationship.therapistId().equals(therapistId))
            .orElse(false);
    if (!active) {
      throw SchedulingErrors.noCareRelationship();
    }

    Instant now = clock.instant();
    AppointmentSeries saved =
        series.save(
            new AppointmentSeries(
                patientId,
                therapistId,
                frequency,
                startDate,
                localTime,
                zone,
                format,
                untilDate,
                occurrences,
                now));

    return generate(saved, now);
  }

  /**
   * Books everything the series calls for that is free, up to the rolling horizon.
   *
   * <p>Each occurrence is booked through the same path as a single appointment, so the exclusion
   * constraint and the availability rules apply to recurring bookings exactly as they do to one-off
   * ones. Anything refused is collected rather than thrown.
   */
  @Transactional
  public SeriesResult generate(AppointmentSeries series, Instant now) {
    List<Appointment> booked = new ArrayList<>();
    List<Instant> skipped = new ArrayList<>();

    for (Instant start : availability.occurrencesOf(series)) {
      if (start.isBefore(now)) {
        continue;
      }
      if (!availability.isOffered(series.getTherapistId(), start, series.getFormat())) {
        skipped.add(start);
        continue;
      }
      try {
        booked.add(
            booking.insert(
                series.getPatientId(),
                series.getTherapistId(),
                start,
                series.getFormat(),
                series.getId(),
                now));
      } catch (RuntimeException e) {
        // A clash, not a failure: record it and carry on with the rest of the series.
        skipped.add(start);
      }
    }
    return new SeriesResult(series, List.copyOf(booked), List.copyOf(skipped));
  }

  /**
   * Ends a series. Occurrences already in the past are untouched; future ones are cancelled, which
   * is what "editing a series affects future occurrences only" means in practice.
   */
  @Transactional
  public AppointmentSeries end(UUID seriesId, UUID actorId, String reason) {
    AppointmentSeries found = require(seriesId, actorId);
    Instant now = clock.instant();
    found.end(now);
    series.save(found);

    for (Appointment appointment : appointments.findBySeriesIdOrderByStartsAtAsc(seriesId)) {
      if (appointment.getStatus().isOpen() && appointment.getStartsAt().isAfter(now)) {
        booking.cancel(appointment.getId(), actorId, reason);
      }
    }
    return found;
  }

  @Transactional(readOnly = true)
  public List<AppointmentSeries> forPatient(UUID patientId) {
    return series.findByPatientIdOrderByStartDateDesc(patientId);
  }

  /** 404 rather than 403 when the series is not the caller's (IDOR). */
  @Transactional(readOnly = true)
  public AppointmentSeries require(UUID seriesId, UUID actorId) {
    return series
        .findById(seriesId)
        .filter(
            found -> found.getPatientId().equals(actorId) || found.getTherapistId().equals(actorId))
        .orElseThrow(NotFoundException::new);
  }
}
