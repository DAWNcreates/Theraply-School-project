package com.theraply.identity.infra.jwt;

import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.source.ImmutableJWKSet;
import com.theraply.shared.security.CurrentUser;
import com.theraply.shared.security.Role;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.stereotype.Component;

/** Issues short-lived RS256 access tokens carrying the user id ({@code sub}) and role. */
@Component
public class AccessTokenIssuer {

  private final JwtEncoder encoder;
  private final JwtProperties properties;
  private final String keyId;
  private final Clock clock;

  AccessTokenIssuer(JwtKeySource keys, JwtProperties properties, Clock clock) {
    RSAKey jwk =
        new RSAKey.Builder(keys.publicKey())
            .privateKey(keys.privateKey())
            .keyID(keys.keyId())
            .build();
    this.encoder = new NimbusJwtEncoder(new ImmutableJWKSet<>(new JWKSet(jwk)));
    this.properties = properties;
    this.keyId = keys.keyId();
    this.clock = clock;
  }

  public IssuedToken issue(UUID userId, Role role) {
    Instant now = clock.instant();
    Instant expiresAt = now.plus(properties.accessTokenTtl());
    JwtClaimsSet claims =
        JwtClaimsSet.builder()
            .issuer(properties.issuer())
            .subject(userId.toString())
            .issuedAt(now)
            .expiresAt(expiresAt)
            .id(UUID.randomUUID().toString())
            .claim(CurrentUser.ROLE_CLAIM, role.name())
            .build();
    JwsHeader header = JwsHeader.with(SignatureAlgorithm.RS256).keyId(keyId).build();
    String value = encoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
    return new IssuedToken(value, expiresAt);
  }

  public record IssuedToken(String value, Instant expiresAt) {

    /** The token is a bearer credential: never print it. */
    @Override
    public String toString() {
      return "IssuedToken[expiresAt=" + expiresAt + "]";
    }
  }
}
