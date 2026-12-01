package com.theraply.shared.security;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Strict CORS allowlist. An empty list means no cross-origin access. A wildcard is rejected at
 * startup because responses carry credentials.
 *
 * <p>Lives in the shared kernel rather than in {@code identity} because it is one allowlist
 * governing two doors: the HTTP filter chain and the STOMP WebSocket endpoint. Browsers do not
 * apply CORS to WebSocket handshakes, so the origin check there is the only thing standing between
 * the socket and cross-site hijacking — and the two must never be configured separately.
 */
@ConfigurationProperties("theraply.security.cors")
public record CorsProperties(List<String> allowedOrigins) {

  public CorsProperties {
    allowedOrigins = allowedOrigins == null ? List.of() : List.copyOf(allowedOrigins);
    if (allowedOrigins.stream().anyMatch(o -> o.contains("*"))) {
      throw new IllegalStateException(
          "theraply.security.cors.allowed-origins must list exact origins; wildcards are not allowed");
    }
  }
}
