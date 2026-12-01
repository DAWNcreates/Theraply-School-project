package com.theraply.shared.security;

import java.util.Optional;
import java.util.UUID;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

/**
 * Reads the authenticated principal from the security context. Identity always comes from the
 * verified token, never from a request body, path or prompt.
 */
public final class CurrentUser {

  public static final String ROLE_CLAIM = "role";

  private CurrentUser() {}

  public static Optional<AuthenticatedUser> get() {
    Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
    if (!(authentication instanceof JwtAuthenticationToken token) || !token.isAuthenticated()) {
      return Optional.empty();
    }
    Jwt jwt = token.getToken();
    try {
      UUID id = UUID.fromString(jwt.getSubject());
      Role role = Role.valueOf(jwt.getClaimAsString(ROLE_CLAIM));
      return Optional.of(new AuthenticatedUser(id, role));
    } catch (IllegalArgumentException | NullPointerException e) {
      return Optional.empty();
    }
  }

  public static AuthenticatedUser require() {
    return get()
        .orElseThrow(() -> new AuthenticationCredentialsNotFoundException("No authenticated user"));
  }
}
