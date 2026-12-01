package com.theraply.identity.infra.jwt;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Access-token settings.
 *
 * @param source {@code dev} (ephemeral in-memory RSA key, never for production) or {@code pem}
 * @param issuer value of the {@code iss} claim, validated on every request. Any string; read it
 *     with {@code getClaimAsString("iss")} because {@code Jwt#getIssuer()} only accepts URLs
 * @param accessTokenTtl lifetime of an access token (kept short; refresh tokens do the rest)
 * @param keyId {@code kid} of the signing key ({@code pem} source)
 * @param privateKeyPem PKCS#8 PEM of the signing key ({@code pem} source)
 * @param publicKeyPem X.509 PEM of the verification key ({@code pem} source)
 */
@ConfigurationProperties("theraply.security.jwt")
public record JwtProperties(
    String source,
    String issuer,
    Duration accessTokenTtl,
    String keyId,
    String privateKeyPem,
    String publicKeyPem) {

  public JwtProperties {
    issuer = issuer == null || issuer.isBlank() ? "theraply" : issuer;
    accessTokenTtl = accessTokenTtl == null ? Duration.ofMinutes(15) : accessTokenTtl;
  }

  /** Never print key material. */
  @Override
  public String toString() {
    return "JwtProperties[source=" + source + ", issuer=" + issuer + ", keyId=" + keyId + "]";
  }
}
