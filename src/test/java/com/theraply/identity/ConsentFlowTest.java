package com.theraply.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.theraply.AbstractIntegrationTest;
import com.theraply.support.ApiTestClient;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.event.EventListener;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.ObjectMapper;

/** Consent grants, withdrawals, the events they publish and the audit trail (N4, N6). */
@AutoConfigureMockMvc
@Import(ConsentFlowTest.EventRecorder.class)
class ConsentFlowTest extends AbstractIntegrationTest {

  /** Captures the domain events other modules will listen to. */
  @TestConfiguration(proxyBeanMethods = false)
  static class EventRecorder {

    static final List<ConsentWithdrawn> WITHDRAWN = new CopyOnWriteArrayList<>();
    static final List<ConsentGranted> GRANTED = new CopyOnWriteArrayList<>();

    @Bean
    Listener consentListener() {
      return new Listener();
    }

    static class Listener {
      // Synchronous listeners, so the assertions do not race with an async one.
      @EventListener
      void onWithdrawn(ConsentWithdrawn event) {
        WITHDRAWN.add(event);
      }

      @EventListener
      void onGranted(ConsentGranted event) {
        GRANTED.add(event);
      }
    }
  }

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;
  @Autowired JdbcTemplate jdbc;

  private ApiTestClient api;

  @BeforeEach
  void setUp() {
    api = new ApiTestClient(mvc, mapper);
    EventRecorder.WITHDRAWN.clear();
    EventRecorder.GRANTED.clear();
  }

  @Test
  void registrationRecordsTheRequiredConsentsWithTheirVersions() throws Exception {
    ApiTestClient.Account account = api.registerPatient();

    mvc.perform(get("/api/v1/me/consents").header("Authorization", api.bearer(account)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(2))
        .andExpect(jsonPath("$[?(@.type == 'TERMS')].active").value(true))
        .andExpect(jsonPath("$[?(@.type == 'PRIVACY')].version").value("2026-01-privacy"));
  }

  @Test
  void grantingAnOptionalConsentPublishesAnEventAndIsIdempotent() throws Exception {
    ApiTestClient.Account account = api.registerPatient();

    grant(account, ConsentType.AI_PROCESSING).andExpect(status().isOk());
    grant(account, ConsentType.AI_PROCESSING).andExpect(status().isOk());

    assertThat(EventRecorder.GRANTED)
        .filteredOn(event -> event.type() == ConsentType.AI_PROCESSING)
        .hasSize(1);
    Integer rows =
        jdbc.queryForObject(
            "select count(*) from consent where user_id = ? and type = 'AI_PROCESSING'",
            Integer.class,
            account.userId());
    assertThat(rows).isEqualTo(1);
  }

  @Test
  void withdrawingAnOptionalConsentPublishesTheEventAndKeepsTheHistory() throws Exception {
    ApiTestClient.Account account = api.registerPatient();
    grant(account, ConsentType.AI_PROCESSING);

    mvc.perform(
            delete("/api/v1/me/consents/AI_PROCESSING")
                .header("Authorization", api.bearer(account)))
        .andExpect(status().isNoContent());

    assertThat(EventRecorder.WITHDRAWN)
        .singleElement()
        .satisfies(
            event -> {
              assertThat(event.userId()).isEqualTo(account.userId());
              assertThat(event.type()).isEqualTo(ConsentType.AI_PROCESSING);
            });
    // The row survives, with a withdrawal timestamp: consent history is auditable.
    assertThat(
            jdbc.queryForObject(
                "select count(*) from consent where user_id = ? and type = 'AI_PROCESSING' and withdrawn_at is not null",
                Integer.class,
                account.userId()))
        .isEqualTo(1);
  }

  @Test
  void withdrawalIsIdempotent() throws Exception {
    ApiTestClient.Account account = api.registerPatient();
    grant(account, ConsentType.JOURNAL_SHARING);

    mvc.perform(
            delete("/api/v1/me/consents/JOURNAL_SHARING")
                .header("Authorization", api.bearer(account)))
        .andExpect(status().isNoContent());
    mvc.perform(
            delete("/api/v1/me/consents/JOURNAL_SHARING")
                .header("Authorization", api.bearer(account)))
        .andExpect(status().isNoContent());

    assertThat(EventRecorder.WITHDRAWN).hasSize(1);
  }

  @Test
  void aConsentCanBeGrantedAgainAfterWithdrawal() throws Exception {
    ApiTestClient.Account account = api.registerPatient();
    grant(account, ConsentType.AI_PROCESSING);
    mvc.perform(
        delete("/api/v1/me/consents/AI_PROCESSING").header("Authorization", api.bearer(account)));

    grant(account, ConsentType.AI_PROCESSING)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.active").value(true));

    assertThat(
            jdbc.queryForObject(
                "select count(*) from consent where user_id = ? and type = 'AI_PROCESSING'",
                Integer.class,
                account.userId()))
        .isEqualTo(2);
  }

  @Test
  void requiredConsentsCannotBeWithdrawn() throws Exception {
    ApiTestClient.Account account = api.registerPatient();

    mvc.perform(delete("/api/v1/me/consents/TERMS").header("Authorization", api.bearer(account)))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("consent-not-withdrawable"))
        .andExpect(jsonPath("$.consentType").value("TERMS"));
    mvc.perform(delete("/api/v1/me/consents/PRIVACY").header("Authorization", api.bearer(account)))
        .andExpect(status().isUnprocessableContent());

    assertThat(EventRecorder.WITHDRAWN).isEmpty();
  }

  @Test
  void everyConsentChangeIsAudited() throws Exception {
    ApiTestClient.Account account = api.registerPatient();
    grant(account, ConsentType.AI_PROCESSING);
    mvc.perform(
        delete("/api/v1/me/consents/AI_PROCESSING").header("Authorization", api.bearer(account)));

    List<String> actions =
        jdbc.queryForList(
            "select action from audit_event where subject_patient_id = ? and resource_type = 'CONSENT'",
            String.class,
            account.userId());
    assertThat(actions).contains("CONSENT_GRANTED", "CONSENT_WITHDRAWN");
  }

  @Test
  void aUserOnlyEverSeesTheirOwnConsents() throws Exception {
    ApiTestClient.Account alice = api.registerPatient();
    ApiTestClient.Account bob = api.registerPatient();
    grant(bob, ConsentType.AI_PROCESSING);

    mvc.perform(get("/api/v1/me/consents").header("Authorization", api.bearer(alice)))
        .andExpect(jsonPath("$.length()").value(2));
  }

  private ResultActions grant(ApiTestClient.Account account, ConsentType type) throws Exception {
    return mvc.perform(
        post("/api/v1/me/consents")
            .header("Authorization", api.bearer(account))
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"type\":\"%s\"}".formatted(type.name())));
  }
}
