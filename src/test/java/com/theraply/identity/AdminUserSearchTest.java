package com.theraply.identity;

import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.theraply.AbstractIntegrationTest;
import com.theraply.identity.infra.jwt.AccessTokenIssuer;
import com.theraply.shared.security.Role;
import com.theraply.support.ApiTestClient;
import java.util.Locale;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;

/**
 * The administrator's account search.
 *
 * <p>The first test is the regression: with no email filter, the null parameter reached Postgres
 * untyped (as {@code bytea}) and every unfiltered search was a 500.
 */
@AutoConfigureMockMvc
class AdminUserSearchTest extends AbstractIntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;
  @Autowired AccessTokenIssuer accessTokens;

  private ApiTestClient api;
  private String adminAuth;

  @BeforeEach
  void setUp() {
    api = new ApiTestClient(mvc, mapper);
    adminAuth = "Bearer " + accessTokens.issue(UUID.randomUUID(), Role.ADMIN).value();
  }

  @Test
  void searchingWithNoFiltersListsAccounts() throws Exception {
    api.registerPatient();

    mvc.perform(get("/api/v1/admin/users").header("Authorization", adminAuth))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.content").isNotEmpty());
  }

  @Test
  void searchingByRoleAloneWorks() throws Exception {
    api.registerTherapist();

    mvc.perform(
            get("/api/v1/admin/users")
                .param("role", "THERAPIST")
                .header("Authorization", adminAuth))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.content[*].role").value(everyItem(is("THERAPIST"))));
  }

  @Test
  void anEmailFragmentMatchesCaseInsensitively() throws Exception {
    ApiTestClient.Account patient = api.registerPatient();
    // The generated address is unique, so its random part isolates this account in a shared DB.
    String fragment = patient.email().substring(5, 17).toUpperCase(Locale.ROOT);

    mvc.perform(
            get("/api/v1/admin/users").param("email", fragment).header("Authorization", adminAuth))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalElements").value(1))
        .andExpect(jsonPath("$.content[0].userId").value(patient.userId().toString()));
  }

  @Test
  void likeWildcardsInTheFragmentAreLiteral() throws Exception {
    api.registerPatient();

    // "%" would match every address if it were passed through as a wildcard.
    mvc.perform(get("/api/v1/admin/users").param("email", "%").header("Authorization", adminAuth))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalElements").value(0));
  }
}
