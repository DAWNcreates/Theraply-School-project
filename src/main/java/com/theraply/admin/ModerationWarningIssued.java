package com.theraply.admin;

import java.time.Instant;
import java.util.UUID;

/**
 * Published when a moderation case ends in a warning, so the person can be told (section 5.16).
 * Identifiers only: neither the report nor the reported content travels with it.
 */
public record ModerationWarningIssued(UUID userId, UUID caseId, Instant at) {}
