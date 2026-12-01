package com.theraply;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.matchesPattern;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.theraply.identity.infra.jwt.AccessTokenIssuer;
import com.theraply.shared.security.Role;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;

/** Phase 0 acceptance: the foundation is wired and reachable. */
@AutoConfigureMockMvc
class FoundationTest extends AbstractIntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired AccessTokenIssuer tokens;
  @Autowired JdbcTemplate jdbc;

  private String bearer(Role role) {
    return "Bearer " + tokens.issue(UUID.randomUUID(), role).value();
  }

  @Test
  void healthIsUpAndAnonymous() throws Exception {
    mvc.perform(get("/actuator/health"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("UP"));
  }

  @Test
  void openApiContractIsReachableWithoutAuthentication() throws Exception {
    mvc.perform(get("/v3/api-docs"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.info.title").value("Theraply API"))
        .andExpect(jsonPath("$.components.securitySchemes.bearerAuth.scheme").value("bearer"));
  }

  @Test
  void flywayInstalledTheRequiredExtensions() {
    List<String> extensions = jdbc.queryForList("select extname from pg_extension", String.class);
    assertThat(extensions).contains("vector", "btree_gist", "pg_trgm");
  }

  @Test
  void anonymousRequestGetsA401ProblemDetailWithCorrelationId() throws Exception {
    mvc.perform(get("/api/v1/anything"))
        .andExpect(status().isUnauthorized())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(header().string("WWW-Authenticate", "Bearer"))
        .andExpect(header().exists("X-Correlation-Id"))
        .andExpect(jsonPath("$.code").value("unauthenticated"))
        .andExpect(jsonPath("$.type").value("urn:theraply:problem:unauthenticated"))
        .andExpect(jsonPath("$.title").value("Authentication required"));
  }

  @Test
  void problemDetailsAreTranslatedFromAcceptLanguage() throws Exception {
    mvc.perform(get("/api/v1/anything").header("Accept-Language", "fr"))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.title").value("Authentification requise"));
  }

  @Test
  void unsupportedLanguageFallsBackToEnglish() throws Exception {
    mvc.perform(get("/api/v1/anything").header("Accept-Language", "ja"))
        .andExpect(jsonPath("$.title").value("Authentication required"));
  }

  @Test
  void wellFormedInboundCorrelationIdIsEchoedAndReportedInTheBody() throws Exception {
    mvc.perform(get("/api/v1/anything").header("X-Correlation-Id", "trace-abc-12345"))
        .andExpect(header().string("X-Correlation-Id", "trace-abc-12345"))
        .andExpect(jsonPath("$.correlationId").value("trace-abc-12345"));
  }

  @Test
  void malformedInboundCorrelationIdIsReplaced() throws Exception {
    mvc.perform(get("/api/v1/anything").header("X-Correlation-Id", "bad id\twith spaces"))
        .andExpect(
            header()
                .string(
                    "X-Correlation-Id",
                    matchesPattern(
                        "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")));
  }

  @Test
  void authenticatedRequestToAnUnknownPathGetsA404ProblemDetail() throws Exception {
    mvc.perform(get("/api/v1/does-not-exist").header("Authorization", bearer(Role.PATIENT)))
        .andExpect(status().isNotFound())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.code").value("not-found"));
  }

  @Test
  void garbageBearerTokenIsRejected() throws Exception {
    mvc.perform(get("/api/v1/anything").header("Authorization", "Bearer not-a-jwt"))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value("unauthenticated"));
  }

  @Test
  void actuatorBeyondHealthIsAdminOnly() throws Exception {
    mvc.perform(get("/actuator/metrics")).andExpect(status().isUnauthorized());
    mvc.perform(get("/actuator/metrics").header("Authorization", bearer(Role.PATIENT)))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("forbidden"));
    mvc.perform(get("/actuator/metrics").header("Authorization", bearer(Role.ADMIN)))
        .andExpect(status().isOk());
  }

  @Test
  void securityHeadersAreSetOnApiResponses() throws Exception {
    mvc.perform(get("/api/v1/anything").secure(true))
        .andExpect(header().string("X-Content-Type-Options", "nosniff"))
        .andExpect(header().string("X-Frame-Options", "DENY"))
        .andExpect(header().string("Referrer-Policy", "no-referrer"))
        .andExpect(
            header()
                .string("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'"))
        .andExpect(header().string("Permissions-Policy", containsString("camera=()")))
        .andExpect(header().string("Strict-Transport-Security", containsString("max-age=31536000")))
        .andExpect(header().string("Cache-Control", containsString("no-store")));
  }

  @Test
  void swaggerUiIsNotSubjectToTheStrictApiContentSecurityPolicy() throws Exception {
    mvc.perform(get("/swagger-ui/index.html"))
        .andExpect(status().isOk())
        .andExpect(header().doesNotExist("Content-Security-Policy"));
  }

  @Test
  void noOriginIsGrantedCrossOriginAccessWhenTheAllowlistIsEmpty() throws Exception {
    // Without Access-Control-Allow-Origin the browser blocks the cross-origin call.
    mvc.perform(
            options("/api/v1/anything")
                .header("Origin", "https://evil.example")
                .header("Access-Control-Request-Method", "GET"))
        .andExpect(header().doesNotExist("Access-Control-Allow-Origin"));
  }

  @Test
  void requestsAreStatelessAndNeverSetASessionCookie() throws Exception {
    mvc.perform(get("/api/v1/does-not-exist").header("Authorization", bearer(Role.PATIENT)))
        .andExpect(header().doesNotExist("Set-Cookie"));
  }
}
