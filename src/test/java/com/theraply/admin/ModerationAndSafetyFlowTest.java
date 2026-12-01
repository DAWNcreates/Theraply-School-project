package com.theraply.admin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.theraply.AbstractIntegrationTest;
import com.theraply.identity.infra.jwt.AccessTokenIssuer;
import com.theraply.safety.SafetyApi;
import com.theraply.shared.security.Role;
import com.theraply.support.ApiTestClient;
import com.theraply.support.CareFixtures;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;

/**
 * Phase 9 end to end: messages and journal entries are assessed without ever being blocked, and an
 * administrator can read reported content only inside a moderation case, with a reason, audited
 * (sections 5.16, 6.4).
 */
@AutoConfigureMockMvc
class ModerationAndSafetyFlowTest extends AbstractIntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;
  @Autowired AccessTokenIssuer accessTokens;
  @Autowired SafetyApi safety;
  @Autowired JdbcTemplate jdbc;

  private CareFixtures fixtures;
  private ApiTestClient api;
  private String adminAuth;
  private ApiTestClient.Account patient;
  private ApiTestClient.Account therapist;
  private UUID conversationId;

  @BeforeEach
  void setUp() throws Exception {
    adminAuth = "Bearer " + accessTokens.issue(UUID.randomUUID(), Role.ADMIN).value();
    fixtures = new CareFixtures(mvc, mapper, adminAuth);
    api = fixtures.api();
    therapist = fixtures.verifiedTherapist();
    patient = fixtures.onboardedPatient();
    fixtures.selectTherapist(patient, therapist);
    conversationId = fixtures.conversationOf(patient);
  }

  private boolean eventuallyHasOpenIncident(UUID patientId) throws InterruptedException {
    for (int attempt = 0; attempt < 50; attempt++) {
      if (safety.hasOpenIncident(patientId)) {
        return true;
      }
      Thread.sleep(100);
    }
    return false;
  }

  // --- non-blocking hooks ---

  /** N13: a message that trips the pipeline is delivered anyway, and flagged afterwards. */
  @Test
  void aPatientMessageIsDeliveredAndThenFlagged() throws Exception {
    UUID messageId = fixtures.send(patient, conversationId, "synthetic-risk-high");

    // Delivered: the therapist can read it.
    String history =
        mvc.perform(
                get("/api/v1/conversations/{id}/messages", conversationId)
                    .header("Authorization", api.bearer(therapist)))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(history).contains(messageId.toString());

    assertThat(eventuallyHasOpenIncident(patient.userId()))
        .as("the pipeline should open an incident after delivery")
        .isTrue();
  }

  /** Only what a patient writes is assessed: the levels describe a patient's risk. */
  @Test
  void aTherapistsMessageIsNotAssessed() throws Exception {
    fixtures.send(therapist, conversationId, "synthetic-risk-high");
    Thread.sleep(1500);

    assertThat(safety.hasOpenIncident(patient.userId())).isFalse();
  }

  @Test
  void aJournalEntryIsSavedAndThenFlagged() throws Exception {
    mvc.perform(
            post("/api/v1/journal/entries")
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"body\":\"synthetic-risk-high\"}"))
        .andExpect(status().isCreated());

    assertThat(eventuallyHasOpenIncident(patient.userId())).isTrue();
  }

  /**
   * N3: a journal-triggered escalation reaches the review queue but does not tell the therapist,
   * because telling them would disclose an entry the patient never shared.
   */
  @Test
  void aJournalEscalationDoesNotNotifyTheTherapist() throws Exception {
    mvc.perform(
            post("/api/v1/journal/entries")
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"body\":\"synthetic-risk-high\"}"))
        .andExpect(status().isCreated());
    assertThat(eventuallyHasOpenIncident(patient.userId())).isTrue();
    Thread.sleep(500);

    String notifications =
        mvc.perform(get("/api/v1/notifications").header("Authorization", api.bearer(therapist)))
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(notifications).doesNotContain("SAFETY_ESCALATION");
  }

  @Test
  void aMessageEscalationNotifiesTheTherapistWithIdentifiersOnly() throws Exception {
    fixtures.send(patient, conversationId, "synthetic-risk-high");
    assertThat(eventuallyHasOpenIncident(patient.userId())).isTrue();

    String notifications = "";
    for (int attempt = 0; attempt < 50 && !notifications.contains("SAFETY_ESCALATION"); attempt++) {
      notifications =
          mvc.perform(get("/api/v1/notifications").header("Authorization", api.bearer(therapist)))
              .andReturn()
              .getResponse()
              .getContentAsString();
      Thread.sleep(100);
    }
    assertThat(notifications).contains("SAFETY_ESCALATION");
    // Never what the patient wrote.
    assertThat(notifications).doesNotContain("synthetic-risk-high");
  }

  @Test
  void theWorkspaceFlagsAPatientWithAnOpenIncident() throws Exception {
    fixtures.send(patient, conversationId, "synthetic-risk-high");
    assertThat(eventuallyHasOpenIncident(patient.userId())).isTrue();

    mvc.perform(get("/api/v1/workspace/patients").header("Authorization", api.bearer(therapist)))
        .andExpect(status().isOk())
        .andExpect(
            jsonPath(
                "$[0].attention[*].reason", org.hamcrest.Matchers.hasItem("OPEN_SAFETY_FLAG")));
  }

  // --- crisis resources ---

  @Test
  void crisisResourcesAreReachableWithoutSigningIn() throws Exception {
    mvc.perform(get("/api/v1/safety/resources").param("country", "FR"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[0].placeholder").value(true))
        .andExpect(jsonPath("$[0].verified").value(false));
  }

  // --- moderation ---

  private UUID reportMessage(ApiTestClient.Account reporter, UUID messageId) throws Exception {
    String body =
        mvc.perform(
                post("/api/v1/reports")
                    .header("Authorization", api.bearer(reporter))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        """
                        {"targetType":"MESSAGE","targetId":"%s","reasonCode":"HARASSMENT"}
                        """
                            .formatted(messageId)))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return UUID.fromString(mapper.readTree(body).get("caseId").asString());
  }

  @Test
  void theCaseQueueAndCaseDetailNeverContainTheReportedText() throws Exception {
    String secret = "A sentence that the admin must not see without stating a reason";
    UUID messageId = fixtures.send(therapist, conversationId, secret);
    UUID caseId = reportMessage(patient, messageId);

    String queue =
        mvc.perform(get("/api/v1/admin/moderation/cases").header("Authorization", adminAuth))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    String detail =
        mvc.perform(
                get("/api/v1/admin/moderation/cases/{id}", caseId)
                    .header("Authorization", adminAuth))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.hasContentSnapshot").value(true))
            .andReturn()
            .getResponse()
            .getContentAsString();

    assertThat(queue).doesNotContain(secret);
    assertThat(detail).doesNotContain(secret);
  }

  /** The only route to a message body, and it requires a reason that is recorded and audited. */
  @Test
  void readingTheReportedContentRequiresAReasonAndIsAudited() throws Exception {
    String secret = "The reported sentence";
    UUID messageId = fixtures.send(therapist, conversationId, secret);
    UUID caseId = reportMessage(patient, messageId);

    // No reason, no content.
    mvc.perform(
            post("/api/v1/admin/moderation/cases/{id}/content", caseId)
                .header("Authorization", adminAuth)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
        .andExpect(status().isBadRequest());

    mvc.perform(
            post("/api/v1/admin/moderation/cases/{id}/content", caseId)
                .header("Authorization", adminAuth)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"reason\":\"Reviewing a harassment report\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.snapshot").value(secret));

    Long audited =
        jdbc.queryForObject(
            "select count(*) from audit_event where action = 'MODERATION_CONTENT_VIEWED' "
                + "and resource_id = ?",
            Long.class,
            caseId.toString());
    assertThat(audited).isEqualTo(1);

    mvc.perform(
            get("/api/v1/admin/moderation/cases/{id}/timeline", caseId)
                .header("Authorization", adminAuth))
        .andExpect(jsonPath("$[*].kind", org.hamcrest.Matchers.hasItem("CONTENT_VIEWED")));
  }

  /** Outside a case an administrator has no route to a conversation at all. */
  @Test
  void anAdministratorCannotReadAConversationDirectly() throws Exception {
    mvc.perform(
            get("/api/v1/conversations/{id}/messages", conversationId)
                .header("Authorization", adminAuth))
        .andExpect(status().isForbidden());
  }

  @Test
  void onlySomeoneInTheConversationCanReportAMessage() throws Exception {
    UUID messageId = fixtures.send(therapist, conversationId, "hello");
    ApiTestClient.Account stranger = fixtures.onboardedPatient();

    mvc.perform(
            post("/api/v1/reports")
                .header("Authorization", api.bearer(stranger))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"targetType":"MESSAGE","targetId":"%s","reasonCode":"HARASSMENT"}
                    """
                        .formatted(messageId)))
        .andExpect(status().isNotFound());
  }

  /** A message is never taken down; the remedies are a warning or a suspension. */
  @Test
  void aMessageCannotBeHidden() throws Exception {
    UUID caseId = reportMessage(patient, fixtures.send(therapist, conversationId, "hello"));

    mvc.perform(
            post("/api/v1/admin/moderation/cases/{id}/resolve", caseId)
                .header("Authorization", adminAuth)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"action\":\"HIDE\"}"))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("moderation-action-not-applicable"));
  }

  @Test
  void suspendingTheSenderStopsThemMessagingAtOnce() throws Exception {
    UUID caseId = reportMessage(patient, fixtures.send(therapist, conversationId, "hello"));

    mvc.perform(
            post("/api/v1/admin/moderation/cases/{id}/resolve", caseId)
                .header("Authorization", adminAuth)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"action\":\"SUSPEND\",\"note\":\"Repeated abuse\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("RESOLVED"));

    // The therapist's access token is still unexpired, but sending checks the account is active.
    mvc.perform(
            post("/api/v1/conversations/{id}/messages", conversationId)
                .header("Authorization", api.bearer(therapist))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"messageId\":\"%s\",\"type\":\"TEXT\",\"body\":\"again\"}"
                        .formatted(UUID.randomUUID())))
        .andExpect(status().isForbidden());

    mvc.perform(
            get("/api/v1/admin/users/{id}", therapist.userId()).header("Authorization", adminAuth))
        .andExpect(jsonPath("$.status").value("SUSPENDED"));
  }

  @Test
  void aResolvedCaseCannotBeResolvedAgain() throws Exception {
    UUID caseId = reportMessage(patient, fixtures.send(therapist, conversationId, "hello"));
    mvc.perform(
            post("/api/v1/admin/moderation/cases/{id}/resolve", caseId)
                .header("Authorization", adminAuth)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"action\":\"DISMISS\"}"))
        .andExpect(status().isOk());

    mvc.perform(
            post("/api/v1/admin/moderation/cases/{id}/resolve", caseId)
                .header("Authorization", adminAuth)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"action\":\"SUSPEND\"}"))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("moderation-case-closed"));

    // The rejected second resolution did not suspend anyone on its way to failing.
    mvc.perform(
            get("/api/v1/admin/users/{id}", therapist.userId()).header("Authorization", adminAuth))
        .andExpect(jsonPath("$.status").value("ACTIVE"));
  }

  // --- the incident queue through the API ---

  @Test
  void anAdministratorWorksAnIncidentThroughTheQueue() throws Exception {
    fixtures.send(patient, conversationId, "synthetic-risk-high");
    assertThat(eventuallyHasOpenIncident(patient.userId())).isTrue();

    String queue =
        mvc.perform(get("/api/v1/admin/safety/incidents").header("Authorization", adminAuth))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID incidentId = null;
    for (var node : mapper.readTree(queue).get("content")) {
      if (node.get("patientId").asString().equals(patient.userId().toString())) {
        incidentId = UUID.fromString(node.get("incidentId").asString());
      }
    }
    assertThat(incidentId).isNotNull();
    // No text in the queue, by design.
    assertThat(queue).doesNotContain("synthetic-risk-high");

    mvc.perform(
            post("/api/v1/admin/safety/incidents/{id}/acknowledge", incidentId)
                .header("Authorization", adminAuth))
        .andExpect(jsonPath("$.status").value("ACKNOWLEDGED"));
    mvc.perform(
            post("/api/v1/admin/safety/incidents/{id}/resolve", incidentId)
                .header("Authorization", adminAuth)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"resolutionCode\":\"FOLLOWED_UP\"}"))
        .andExpect(jsonPath("$.status").value("RESOLVED"));
  }
}
