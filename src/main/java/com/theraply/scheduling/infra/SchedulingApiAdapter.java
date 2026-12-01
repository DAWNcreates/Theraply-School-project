package com.theraply.scheduling.infra;

import com.theraply.scheduling.AppointmentStatus;
import com.theraply.scheduling.SchedulingApi;
import com.theraply.scheduling.domain.Appointment;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Serves the scheduling module's public API to other modules. */
@Service
class SchedulingApiAdapter implements SchedulingApi {

  private final AppointmentRepository appointments;

  SchedulingApiAdapter(AppointmentRepository appointments) {
    this.appointments = appointments;
  }

  @Override
  @Transactional(readOnly = true)
  public Optional<AppointmentView> find(UUID appointmentId) {
    return appointments.findById(appointmentId).map(SchedulingApiAdapter::toView);
  }

  @Override
  @Transactional(readOnly = true)
  public List<AppointmentView> upcomingFor(UUID userId, Instant from, Instant to) {
    return appointments.findOccupyingCalendar(userId, from, to).stream()
        .map(SchedulingApiAdapter::toView)
        .toList();
  }

  @Override
  @Transactional(readOnly = true)
  public List<AppointmentView> startingBetween(Instant from, Instant to) {
    return appointments.findStartingBetween(from, to).stream()
        .map(SchedulingApiAdapter::toView)
        .toList();
  }

  @Override
  @Transactional(readOnly = true)
  public boolean hasCompletedAppointment(UUID patientId, UUID therapistId) {
    return appointments.existsByPatientIdAndTherapistIdAndStatus(
        patientId, therapistId, AppointmentStatus.COMPLETED);
  }

  private static AppointmentView toView(Appointment appointment) {
    return new AppointmentView(
        appointment.getId(),
        appointment.getPatientId(),
        appointment.getTherapistId(),
        appointment.getStartsAt(),
        appointment.getEndsAt(),
        appointment.getFormat(),
        appointment.getStatus());
  }
}
