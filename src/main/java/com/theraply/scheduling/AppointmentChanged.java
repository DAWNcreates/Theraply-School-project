package com.theraply.scheduling;

import java.time.Instant;
import java.util.UUID;

/**
 * Published whenever an appointment's status changes: confirmed, cancelled, rescheduled, completed
 * or marked as a no-show.
 *
 * <p>Carries no reason text. A cancellation reason is written by a person and can say anything at
 * all, so it never travels in an event that notifications might render (N7).
 *
 * @param replacedBy the new appointment when this one was rescheduled, otherwise null
 */
public record AppointmentChanged(
    UUID appointmentId,
    UUID patientId,
    UUID therapistId,
    AppointmentStatus from,
    AppointmentStatus to,
    UUID changedBy,
    UUID replacedBy,
    Instant startsAt,
    Instant changedAt) {}
