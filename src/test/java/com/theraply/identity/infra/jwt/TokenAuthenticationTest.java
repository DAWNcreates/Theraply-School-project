package com.theraply.identity.infra.jwt;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.theraply.AbstractIntegrationTest;
import com.theraply.shared.security.Role;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;

/** The real filter chain must reject every token that is not exactly what we issued. */
@AutoConfigureMockMvc
class TokenAuthenticationTest extends AbstractIntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired JwtKeySource keys;
  @Autowired Clock clock;

  private static JwtProperties props(String issuer) {
    return new JwtProperties("dev", issuer, Duration.ofMinutes(15), null, null, null);
  }

  private String call(AccessTokenIssuer issuer) {
    return "Bearer " + issuer.issue(UUID.randomUUID(), Role.PATIENT).value();
  }

  @Test
  void tokenWeIssuedIsAccepted() throws Exception {
    // An authenticated request to an unmapped path is a 404: it got past authentication.
    mvc.perform(
            get("/api/v1/nothing")
                .header(
                    "Authorization", call(new AccessTokenIssuer(keys, props("theraply"), clock))))
        .andExpect(status().isNotFound());
  }

  @Test
  void tokenFromAnotherIssuerIsRejected() throws Exception {
    mvc.perform(
            get("/api/v1/nothing")
                .header("Authorization", call(new AccessTokenIssuer(keys, props("evil"), clock))))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value("unauthenticated"));
  }

  @Test
  void tokenSignedWithAnotherKeyIsRejected() throws Exception {
    AccessTokenIssuer forger =
        new AccessTokenIssuer(new DevJwtKeySource(), props("theraply"), clock);

    mvc.perform(get("/api/v1/nothing").header("Authorization", call(forger)))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void expiredTokenIsRejected() throws Exception {
    Clock past = Clock.fixed(Instant.now().minus(Duration.ofHours(2)), ZoneOffset.UTC);

    mvc.perform(
            get("/api/v1/nothing")
                .header(
                    "Authorization", call(new AccessTokenIssuer(keys, props("theraply"), past))))
        .andExpect(status().isUnauthorized());
  }
}
