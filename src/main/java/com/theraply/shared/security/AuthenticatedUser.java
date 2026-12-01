package com.theraply.shared.security;

import java.util.UUID;

/** The authenticated principal as seen by application code. */
public record AuthenticatedUser(UUID id, Role role) {}
