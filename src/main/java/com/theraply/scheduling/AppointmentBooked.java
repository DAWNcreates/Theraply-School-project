package com.theraply.scheduling;

import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import java.time.Instant;
import java.util.UUID;

/** Published when an appointment is booked. Notifications and reminders hang off this. */
public record AppointmentBooked(
    UUID appointmentId,
    UUID patientId,
    UUID therapistId,
    Instant startsAt,
    Instant endsAt,
    SessionFormat format,
    AppointmentStatus status,
    Instant bookedAt) {}
