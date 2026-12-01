package com.theraply.therapists;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Published when a therapist edits their licence or credentials. The admin module opens a new
 * verification case; {@code wasVerified} says whether a verified badge was just revoked, which the
 * reviewer should know.
 */
public record CredentialsChanged(
    UUID therapistId, boolean wasVerified, LocalDate licenseExpiresAt, Instant changedAt) {}
