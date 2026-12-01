package com.theraply.support;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * The setup most integration tests from Phase 5 on need: an onboarded patient, a verified
 * therapist, a care relationship between them, and the conversation it opens — all through the real
 * API.
 */
public class CareFixtures {

  private final MockMvc mvc;
  private final ObjectMapper mapper;
  private final ApiTestClient api;
  private final String adminAuth;

  public CareFixtures(MockMvc mvc, ObjectMapper mapper, String adminAuth) {
    this.mvc = mvc;
    this.mapper = mapper;
    this.api = new ApiTestClient(mvc, mapper);
    this.adminAuth = adminAuth;
  }

  public ApiTestClient api() {
    return api;
  }

  public ApiTestClient.Account onboardedPatient() throws Exception {
    ApiTestClient.Account account = api.registerPatient();
    String auth = api.bearer(account);
    step(auth, "ABOUT_YOU", "{\"ageRange\":\"AGE_25_34\"}");
    step(auth, "CONCERNS", "{\"concerns\":[\"ANXIETY\"]}");
    step(auth, "GOALS", "{\"goals\":[\"MANAGE_ANXIETY\"]}");
    step(
        auth,
        "THERAPIST_PREFERENCES",
        "{\"languages\":[\"fr\"],\"languageStrength\":\"PREFER\",\"approaches\":[\"CBT\"]}");
    step(auth, "SESSION_PREFERENCES", "{\"formats\":[\"VIDEO\"]}");
    mvc.perform(post("/api/v1/patients/me/onboarding/complete").header("Authorization", auth))
        .andExpect(status().isOk());
    grantConsent(auth, "THERAPIST_DATA_ACCESS");
    return account;
  }

  public void grantConsent(String auth, String type) throws Exception {
    mvc.perform(
            post("/api/v1/me/consents")
                .header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"type\":\"%s\"}".formatted(type)))
        .andExpect(status().isOk());
  }

  private void step(String auth, String step, String body) throws Exception {
    mvc.perform(
            patch("/api/v1/patients/me/onboarding/{step}", step)
                .header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().isOk());
  }

  public ApiTestClient.Account verifiedTherapist() throws Exception {
    ApiTestClient.Account account = api.registerTherapist();
    String auth = api.bearer(account);
    mvc.perform(
            put("/api/v1/therapists/me/profile")
                .header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"displayName":"Dr Synthetic","bio":"Tests.","yearsExperience":5,
                     "gender":"FEMALE","specializations":["ANXIETY"],"approaches":["CBT"],
                     "languages":["fr"],"clientPopulations":["Adults"]}
                    """))
        .andExpect(status().isOk());
    mvc.perform(
            put("/api/v1/therapists/me/credentials")
                .header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"licenseNumber":"SYNTH-%s","licenseAuthority":"Example Board",
                     "licenseExpiresAt":"2032-01-01","credentials":[]}
                    """
                        .formatted(UUID.randomUUID().toString().substring(0, 8))))
        .andExpect(status().isOk());
    mvc.perform(
            put("/api/v1/therapists/me/session-types")
                .header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"sessionTypes":[{"format":"VIDEO","durationMinutes":60,"priceMinor":6000,
                     "currency":"EUR"}]}
                    """))
        .andExpect(status().isOk());
    approve(account.userId());
    return account;
  }

  /** Verification cases open on a module event, so this polls for the case. */
  private void approve(UUID therapistId) throws Exception {
    UUID caseId = null;
    for (int attempt = 0; attempt < 50 && caseId == null; attempt++) {
      String body =
          mvc.perform(
                  get("/api/v1/admin/therapists/verification")
                      .header("Authorization", adminAuth)
                      .param("status", "PENDING")
                      .param("therapistId", therapistId.toString())
                      .param("size", "100"))
              .andExpect(status().isOk())
              .andReturn()
              .getResponse()
              .getContentAsString();
      for (JsonNode node : mapper.readTree(body).get("content")) {
        if (node.get("therapistId").asString().equals(therapistId.toString())
            && !node.get("licenseExpiresAt").isNull()) {
          caseId = UUID.fromString(node.get("id").asString());
        }
      }
      if (caseId == null) {
        Thread.sleep(100);
      }
    }
    assertThat(caseId).as("no reviewable verification case").isNotNull();
    mvc.perform(
            post("/api/v1/admin/therapists/verification/{id}/start-review", caseId)
                .header("Authorization", adminAuth))
        .andExpect(status().isOk());
    mvc.perform(
            post("/api/v1/admin/therapists/verification/{id}/approve", caseId)
                .header("Authorization", adminAuth)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"notes\":\"Checked.\"}"))
        .andExpect(status().isOk());
  }

  public UUID selectTherapist(ApiTestClient.Account patient, ApiTestClient.Account therapist)
      throws Exception {
    String body =
        mvc.perform(
                post("/api/v1/care/relationships")
                    .header("Authorization", api.bearer(patient))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        "{\"therapistId\":\"%s\",\"scopes\":[\"INTAKE\"]}"
                            .formatted(therapist.userId())))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return UUID.fromString(mapper.readTree(body).get("relationshipId").asString());
  }

  /** The conversation a care relationship opens, created on a module event. */
  public UUID conversationOf(ApiTestClient.Account who) throws Exception {
    for (int attempt = 0; attempt < 50; attempt++) {
      String body =
          mvc.perform(get("/api/v1/conversations").header("Authorization", api.bearer(who)))
              .andExpect(status().isOk())
              .andReturn()
              .getResponse()
              .getContentAsString();
      JsonNode conversations = mapper.readTree(body);
      if (!conversations.isEmpty()) {
        return UUID.fromString(conversations.get(0).get("conversationId").asString());
      }
      Thread.sleep(100);
    }
    throw new AssertionError("No conversation was created for the care relationship");
  }

  /** Sends a text message and returns its id. */
  public UUID send(ApiTestClient.Account who, UUID conversationId, String body) throws Exception {
    UUID messageId = UUID.randomUUID();
    mvc.perform(
            post("/api/v1/conversations/{id}/messages", conversationId)
                .header("Authorization", api.bearer(who))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"messageId\":\"%s\",\"type\":\"TEXT\",\"body\":\"%s\"}"
                        .formatted(messageId, body)))
        .andExpect(status().isCreated());
    return messageId;
  }
}
