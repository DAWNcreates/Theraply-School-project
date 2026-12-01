package com.theraply.wellbeing;

import java.time.Instant;
import java.util.UUID;

/**
 * Published when a patient submits a worksheet, so the therapist can be told there is something to
 * look at (section 5.13).
 *
 * <p>Identifiers only. The answers are the patient's account of their own thoughts and never travel
 * in an event (N7).
 */
public record WorksheetSubmitted(
    UUID assignmentId, UUID patientId, UUID therapistId, Instant submittedAt) {}
