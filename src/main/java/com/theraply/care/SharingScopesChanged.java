package com.theraply.care;

import java.time.Instant;
import java.util.Set;
import java.util.UUID;

/**
 * Published when a patient changes what they share. Modules holding data derived from a scope that
 * was just revoked must stop serving it to the therapist.
 */
public record SharingScopesChanged(
    UUID relationshipId,
    UUID patientId,
    UUID therapistId,
    Set<SharingScope> grantedScopes,
    Set<SharingScope> revokedScopes,
    Instant changedAt) {}
