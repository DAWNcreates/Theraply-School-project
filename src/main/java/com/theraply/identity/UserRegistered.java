package com.theraply.identity;

import com.theraply.shared.security.Role;
import java.time.Instant;
import java.util.UUID;

/**
 * Published when an account is created. Carries no personal data beyond the id and role: listeners
 * that need more must ask the identity module (N7).
 */
public record UserRegistered(UUID userId, Role role, Instant registeredAt) {}
