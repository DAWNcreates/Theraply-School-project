package com.theraply.identity;

import java.time.Instant;
import java.util.UUID;

/**
 * Published when a user withdraws a consent. Listeners must stop the related processing and purge
 * derived data (N4): AI_PROCESSING purges vectors and insights, JOURNAL_SHARING revokes shares,
 * THERAPIST_DATA_ACCESS ends scoped therapist access.
 */
public record ConsentWithdrawn(
    UUID userId, ConsentType type, String version, Instant withdrawnAt) {}
