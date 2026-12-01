package com.theraply.identity.infra.jwt;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.theraply.shared.security.Role;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;

class AccessTokenTest {

  private static final Instant NOW =
      Instant.now().plusSeconds(3600); // valid for the decoder's own clock
  private static final Clock CLOCK = Clock.fixed(NOW, ZoneOffset.UTC);
  private static final JwtProperties PROPS =
      new JwtProperties("dev", "theraply", Duration.ofMinutes(15), null, null, null);

  private final DevJwtKeySource keys = new DevJwtKeySource();
  private final AccessTokenIssuer issuer = new AccessTokenIssuer(keys, PROPS, CLOCK);

  private NimbusJwtDecoder decoderFor(JwtKeySource source) {
    return NimbusJwtDecoder.withPublicKey(source.publicKey()).build();
  }

  @Test
  void issuesAnRs256TokenWithKidSubjectRoleAndShortLifetime() {
    UUID userId = UUID.randomUUID();

    AccessTokenIssuer.IssuedToken token = issuer.issue(userId, Role.THERAPIST);
    Jwt jwt = decoderFor(keys).decode(token.value());

    assertThat(jwt.getHeaders()).containsEntry("alg", "RS256").containsEntry("kid", keys.keyId());
    assertThat(jwt.getSubject()).isEqualTo(userId.toString());
    assertThat(jwt.getClaimAsString("role")).isEqualTo("THERAPIST");
    // iss may be any string; Jwt#getIssuer() would insist on a URL.
    assertThat(jwt.getClaimAsString("iss")).isEqualTo("theraply");
    assertThat(jwt.getId()).isNotBlank();
    assertThat(Duration.between(jwt.getIssuedAt(), jwt.getExpiresAt()))
        .isEqualTo(Duration.ofMinutes(15));
    assertThat(token.expiresAt()).isEqualTo(NOW.plus(Duration.ofMinutes(15)));
  }

  @Test
  void everyTokenHasAUniqueId() {
    UUID userId = UUID.randomUUID();
    Jwt first = decoderFor(keys).decode(issuer.issue(userId, Role.PATIENT).value());
    Jwt second = decoderFor(keys).decode(issuer.issue(userId, Role.PATIENT).value());

    assertThat(first.getId()).isNotEqualTo(second.getId());
  }

  @Test
  void aTokenSignedByAnotherKeyIsRejected() {
    DevJwtKeySource other = new DevJwtKeySource();
    String forged =
        new AccessTokenIssuer(other, PROPS, CLOCK).issue(UUID.randomUUID(), Role.ADMIN).value();

    assertThatThrownBy(() -> decoderFor(keys).decode(forged)).isInstanceOf(JwtException.class);
  }

  @Test
  void anExpiredTokenIsRejected() {
    Clock past = Clock.fixed(Instant.parse("2020-01-01T00:00:00Z"), ZoneOffset.UTC);
    String expired =
        new AccessTokenIssuer(keys, PROPS, past).issue(UUID.randomUUID(), Role.PATIENT).value();

    assertThatThrownBy(() -> decoderFor(keys).decode(expired)).isInstanceOf(JwtException.class);
  }

  @Test
  void theIssuedTokenNeverAppearsInToString() {
    AccessTokenIssuer.IssuedToken token = issuer.issue(UUID.randomUUID(), Role.PATIENT);

    assertThat(token.toString()).doesNotContain(token.value());
  }

  @Test
  void pemKeySourceParsesKeysAndRejectsBadInput() throws Exception {
    KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
    generator.initialize(2048);
    KeyPair pair = generator.generateKeyPair();
    String privatePem = pem("PRIVATE KEY", pair.getPrivate().getEncoded());
    String publicPem = pem("PUBLIC KEY", pair.getPublic().getEncoded());

    PemJwtKeySource source =
        new PemJwtKeySource(
            new JwtProperties("pem", "theraply", null, "prod-1", privatePem, publicPem));
    assertThat(source.keyId()).isEqualTo("prod-1");
    assertThat(source.publicKey().getEncoded()).isEqualTo(pair.getPublic().getEncoded());

    assertThatThrownBy(
            () ->
                new PemJwtKeySource(
                    new JwtProperties("pem", "theraply", null, "k", "garbage", publicPem)))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageNotContaining("garbage");
    assertThatThrownBy(
            () ->
                new PemJwtKeySource(
                    new JwtProperties("pem", "theraply", null, null, privatePem, publicPem)))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("required");
  }

  @Test
  void propertiesNeverPrintKeyMaterial() {
    JwtProperties props =
        new JwtProperties("pem", "theraply", null, "k1", "PRIVATE-PEM-BODY", "PUBLIC-PEM-BODY");

    assertThat(props.toString())
        .doesNotContain("PRIVATE-PEM-BODY")
        .doesNotContain("PUBLIC-PEM-BODY");
  }

  static String pem(String label, byte[] der) {
    String body = Base64.getMimeEncoder(64, "\n".getBytes()).encodeToString(der);
    return "-----BEGIN " + label + "-----\n" + body + "\n-----END " + label + "-----";
  }
}
