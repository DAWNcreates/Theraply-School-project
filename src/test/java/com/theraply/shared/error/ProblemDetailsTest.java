package com.theraply.shared.error;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.theraply.AbstractIntegrationTest;
import com.theraply.identity.infra.jwt.AccessTokenIssuer;
import com.theraply.shared.security.Role;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Controller;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseBody;

/** Error contract: RFC 9457 problem details, stable codes, i18n, and no leakage of content (N7). */
@AutoConfigureMockMvc
@Import(ProblemDetailsTest.TestEndpoints.class)
class ProblemDetailsTest extends AbstractIntegrationTest {

  @TestConfiguration(proxyBeanMethods = false)
  static class TestEndpoints {
    @Bean
    Probe probe() {
      return new Probe();
    }
  }

  /**
   * Registered above; Boot's test type filter keeps nested test classes out of component scanning.
   */
  @Controller
  @RequestMapping("/api/v1/_probe")
  @ResponseBody
  public static class Probe {

    public record Body(@NotBlank String name, String secret) {}

    @PostMapping("/validate")
    @PreAuthorize("isAuthenticated()")
    public String validate(@Valid @RequestBody Body body) {
      return "ok";
    }

    @GetMapping("/conflict")
    @PreAuthorize("isAuthenticated()")
    public String conflict() {
      throw new ConflictException(
          "slot-taken", Map.of("alternatives", List.of("slot-a", "slot-b")));
    }

    @GetMapping("/rule")
    @PreAuthorize("isAuthenticated()")
    public String rule() {
      throw new BusinessRuleException("minimum-notice");
    }

    @GetMapping("/missing")
    @PreAuthorize("isAuthenticated()")
    public String missing() {
      throw new NotFoundException();
    }

    @GetMapping("/boom")
    @PreAuthorize("isAuthenticated()")
    public String boom() {
      throw new IllegalStateException("the patient wrote something private here");
    }

    @GetMapping("/admin")
    @PreAuthorize("hasRole('ADMIN')")
    public String admin() {
      return "ok";
    }
  }

  @Autowired MockMvc mvc;
  @Autowired AccessTokenIssuer tokens;

  private String bearer(Role role) {
    return "Bearer " + tokens.issue(UUID.randomUUID(), role).value();
  }

  @Test
  void validationFailureListsFieldsAndCodesButNeverTheRejectedValues() throws Exception {
    MvcResult result =
        mvc.perform(
                post("/api/v1/_probe/validate")
                    .header("Authorization", bearer(Role.PATIENT))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"name\":\"\",\"secret\":\"hunter2-private-value\"}"))
            .andExpect(status().isBadRequest())
            .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
            .andExpect(jsonPath("$.code").value("validation"))
            .andExpect(jsonPath("$.errors[0].field").value("name"))
            .andExpect(jsonPath("$.errors[0].code").value("NotBlank"))
            .andReturn();

    assertThat(result.getResponse().getContentAsString()).doesNotContain("hunter2-private-value");
  }

  @Test
  void validationTitleIsTranslated() throws Exception {
    mvc.perform(
            post("/api/v1/_probe/validate")
                .header("Authorization", bearer(Role.PATIENT))
                .header("Accept-Language", "fr")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"\"}"))
        .andExpect(jsonPath("$.title").value("Validation échouée"));
  }

  @Test
  void malformedJsonIsABadRequestThatDoesNotEchoTheBody() throws Exception {
    MvcResult result =
        mvc.perform(
                post("/api/v1/_probe/validate")
                    .header("Authorization", bearer(Role.PATIENT))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"name\": private-text-that-is-not-json"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value("bad-request"))
            .andReturn();

    assertThat(result.getResponse().getContentAsString()).doesNotContain("private-text");
  }

  @Test
  void conflictCarriesItsCodeAndExtraProperties() throws Exception {
    mvc.perform(get("/api/v1/_probe/conflict").header("Authorization", bearer(Role.PATIENT)))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("slot-taken"))
        .andExpect(jsonPath("$.alternatives[0]").value("slot-a"))
        .andExpect(jsonPath("$.alternatives[1]").value("slot-b"));
  }

  @Test
  void businessRuleViolationIs422() throws Exception {
    mvc.perform(get("/api/v1/_probe/rule").header("Authorization", bearer(Role.PATIENT)))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("minimum-notice"));
  }

  @Test
  void notFoundIs404() throws Exception {
    mvc.perform(get("/api/v1/_probe/missing").header("Authorization", bearer(Role.PATIENT)))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("not-found"));
  }

  @Test
  void unexpectedFailuresAreOpaqueToTheClient() throws Exception {
    MvcResult result =
        mvc.perform(get("/api/v1/_probe/boom").header("Authorization", bearer(Role.PATIENT)))
            .andExpect(status().isInternalServerError())
            .andExpect(jsonPath("$.code").value("internal"))
            .andExpect(jsonPath("$.correlationId").exists())
            .andReturn();

    assertThat(result.getResponse().getContentAsString())
        .doesNotContain("private")
        .doesNotContain("IllegalStateException");
  }

  @Test
  void methodSecurityDenialIs403ForTheWrongRoleAnd200ForTheRightOne() throws Exception {
    mvc.perform(get("/api/v1/_probe/admin").header("Authorization", bearer(Role.PATIENT)))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("forbidden"));
    mvc.perform(get("/api/v1/_probe/admin").header("Authorization", bearer(Role.THERAPIST)))
        .andExpect(status().isForbidden());
    mvc.perform(get("/api/v1/_probe/admin").header("Authorization", bearer(Role.ADMIN)))
        .andExpect(status().isOk());
  }

  @Test
  void anonymousCallerNeverReachesTheController() throws Exception {
    mvc.perform(get("/api/v1/_probe/admin"))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value("unauthenticated"));
  }

  @Test
  void wrongMethodIs405AndWrongMediaTypeIs415() throws Exception {
    mvc.perform(delete("/api/v1/_probe/conflict").header("Authorization", bearer(Role.PATIENT)))
        .andExpect(status().isMethodNotAllowed())
        .andExpect(jsonPath("$.code").value("method-not-allowed"));
    mvc.perform(
            post("/api/v1/_probe/validate")
                .header("Authorization", bearer(Role.PATIENT))
                .contentType(MediaType.TEXT_PLAIN)
                .content("name=x"))
        .andExpect(status().isUnsupportedMediaType())
        .andExpect(jsonPath("$.code").value("unsupported-media-type"));
  }
}
