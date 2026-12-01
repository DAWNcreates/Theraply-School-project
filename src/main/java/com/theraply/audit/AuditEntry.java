package com.theraply.audit;

import java.util.UUID;

/**
 * What happened, to which resource, and (when a patient's data is involved) whose data. The actor,
 * time, IP hash and correlation id are filled in by the {@link AuditService}. Never put content
 * (message text, note text, journal text) into any field (N7).
 *
 * @param action stable verb such as {@code CLINICAL_NOTE_READ} or {@code CONSENT_WITHDRAWN}
 * @param resourceType kind of resource, such as {@code PRIVATE_NOTE}
 * @param resourceId identifier of the resource (an id, never content)
 * @param subjectPatientId the patient whose data was accessed, if any
 */
public record AuditEntry(
    String action,
    String resourceType,
    String resourceId,
    UUID subjectPatientId,
    AuditOutcome outcome) {}
