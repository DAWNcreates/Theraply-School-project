package com.theraply.identity;

import java.time.Instant;
import java.util.UUID;

/** Published when a user grants a consent (or re-grants one after withdrawal). */
public record ConsentGranted(UUID userId, ConsentType type, String version, Instant grantedAt) {}
