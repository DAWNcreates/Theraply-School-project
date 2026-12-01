package com.theraply.care;

import java.time.Instant;
import java.util.Set;
import java.util.UUID;

/**
 * Published when a patient starts working with a therapist. Listeners may set up whatever the
 * relationship needs (a conversation, a workspace entry), but must still ask {@link
 * CareAccessPolicy} before showing anything: scopes change after the start.
 */
public record CareRelationshipStarted(
    UUID relationshipId,
    UUID patientId,
    UUID therapistId,
    Set<SharingScope> grantedScopes,
    Instant startedAt) {}
