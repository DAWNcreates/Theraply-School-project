package com.theraply.safety;

import java.time.Instant;
import java.util.UUID;

/**
 * Published when the escalation policy says a person should be told (section 6.4).
 *
 * <p>Identifiers and a level only. "A safety escalation was raised for your patient" is what a
 * notification may say; what the patient wrote is not in this event and cannot be reached from it.
 *
 * @param therapistId the patient's current therapist, or null when they have none
 * @param notifyTherapist whether the policy says the therapist should be told for this source
 * @param incidentId the incident opened for the review queue, or null when the level did not call
 *     for one
 */
public record SafetyEscalated(
    UUID patientId,
    UUID therapistId,
    RiskLevel level,
    SafetySource source,
    boolean notifyTherapist,
    boolean urgent,
    UUID incidentId,
    Instant at) {}
