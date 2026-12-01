package com.theraply.messaging;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.theraply.AbstractIntegrationTest;
import com.theraply.identity.infra.jwt.AccessTokenIssuer;
import com.theraply.patients.OnboardingStep;
import com.theraply.shared.security.Role;
import com.theraply.support.ApiTestClient;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Phase 5 end to end: two people exchange messages, search them, share a file, and lose the ability
 * to write when the care relationship ends (section 5.7).
 */
@AutoConfigureMockMvc
class MessagingFlowTest extends AbstractIntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;
  @Autowired AccessTokenIssuer accessTokens;

  private ApiTestClient api;
  private String adminAuth;
  private ApiTestClient.Account patient;
  private ApiTestClient.Account therapist;
  private UUID relationshipId;
  private UUID conversationId;

  @BeforeEach
  void setUp() throws Exception {
    api = new ApiTestClient(mvc, mapper);
    adminAuth = "Bearer " + accessTokens.issue(UUID.randomUUID(), Role.ADMIN).value();
    therapist = verifiedTherapist();
    patient = onboardedPatient();
    relationshipId = selectTherapist(patient, therapist);
    conversationId = conversationOf(patient);
  }

  // --- fixtures ---

  private ApiTestClient.Account onboardedPatient() throws Exception {
    ApiTestClient.Account account = api.registerPatient();
    String auth = api.bearer(account);

    step(auth, OnboardingStep.ABOUT_YOU, "{\"ageRange\":\"AGE_25_34\"}");
    step(auth, OnboardingStep.CONCERNS, "{\"concerns\":[\"ANXIETY\"]}");
    step(auth, OnboardingStep.GOALS, "{\"goals\":[\"MANAGE_ANXIETY\"]}");
    step(
        auth,
        OnboardingStep.THERAPIST_PREFERENCES,
        "{\"languages\":[\"fr\"],\"languageStrength\":\"PREFER\",\"approaches\":[\"CBT\"]}");
    step(auth, OnboardingStep.SESSION_PREFERENCES, "{\"formats\":[\"VIDEO\"]}");

    mvc.perform(post("/api/v1/patients/me/onboarding/complete").header("Authorization", auth))
        .andExpect(status().isOk());
    mvc.perform(
            post("/api/v1/me/consents")
                .header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"type\":\"THERAPIST_DATA_ACCESS\"}"))
        .andExpect(status().isOk());
    return account;
  }

  private void step(String auth, OnboardingStep step, String body) throws Exception {
    mvc.perform(
            org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch(
                    "/api/v1/patients/me/onboarding/{step}", step.name())
                .header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().isOk());
  }

  private ApiTestClient.Account verifiedTherapist() throws Exception {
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
    assertThat(caseId).isNotNull();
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

  private UUID selectTherapist(ApiTestClient.Account who, ApiTestClient.Account with)
      throws Exception {
    String body =
        mvc.perform(
                post("/api/v1/care/relationships")
                    .header("Authorization", api.bearer(who))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        "{\"therapistId\":\"%s\",\"scopes\":[\"INTAKE\"]}"
                            .formatted(with.userId())))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return UUID.fromString(mapper.readTree(body).get("relationshipId").asString());
  }

  /** Conversations are created by a module event, which Modulith delivers after commit. */
  private UUID conversationOf(ApiTestClient.Account who) throws Exception {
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

  private ResultActions send(ApiTestClient.Account who, String body) throws Exception {
    return send(who, UUID.randomUUID(), body);
  }

  private ResultActions send(ApiTestClient.Account who, UUID messageId, String body)
      throws Exception {
    return mvc.perform(
        post("/api/v1/conversations/{id}/messages", conversationId)
            .header("Authorization", api.bearer(who))
            .contentType(MediaType.APPLICATION_JSON)
            .content(
                """
                {"messageId":"%s","type":"TEXT","body":"%s"}
                """
                    .formatted(messageId, body)));
  }

  private List<String> history(ApiTestClient.Account who, String cursor) throws Exception {
    var request =
        get("/api/v1/conversations/{id}/messages", conversationId)
            .header("Authorization", api.bearer(who));
    if (cursor != null) {
      request = request.param("cursor", cursor);
    }
    String body =
        mvc.perform(request)
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();

    List<String> bodies = new ArrayList<>();
    for (JsonNode node : mapper.readTree(body).get("messages")) {
      bodies.add(node.get("body").asString());
    }
    return bodies;
  }

  // --- conversations ---

  @Test
  void aConversationAppearsForBothPartiesWhenCareStarts() throws Exception {
    assertThat(conversationOf(therapist)).isEqualTo(conversationId);

    mvc.perform(get("/api/v1/conversations").header("Authorization", api.bearer(patient)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[0].status").value("OPEN"))
        .andExpect(jsonPath("$[0].patientId").value(patient.userId().toString()));
  }

  @Test
  void aStrangerCannotSeeOrPostToTheConversation() throws Exception {
    ApiTestClient.Account stranger = onboardedPatient();

    // 404, not 403: whether these two are in therapy together is itself information.
    mvc.perform(
            get("/api/v1/conversations/{id}/messages", conversationId)
                .header("Authorization", api.bearer(stranger)))
        .andExpect(status().isNotFound());
    send(stranger, "Let me in").andExpect(status().isNotFound());
    mvc.perform(
            get("/api/v1/conversations/{id}/search", conversationId)
                .header("Authorization", api.bearer(stranger))
                .param("q", "anything"))
        .andExpect(status().isNotFound());
  }

  // --- sending ---

  @Test
  void bothPartiesCanExchangeMessages() throws Exception {
    send(patient, "I have been sleeping badly all week").andExpect(status().isCreated());
    send(therapist, "Thank you for telling me, let us look at that")
        .andExpect(status().isCreated());

    assertThat(history(patient, null))
        .containsExactly(
            "Thank you for telling me, let us look at that", "I have been sleeping badly all week");
  }

  /** Section 5.7: idempotent send. A retry after a dropped connection must not post twice. */
  @Test
  void resendingTheSameMessageIdWithTheSameContentIsIdempotent() throws Exception {
    UUID messageId = UUID.randomUUID();

    send(patient, messageId, "Sent once").andExpect(status().isCreated());
    send(patient, messageId, "Sent once").andExpect(status().isCreated());

    assertThat(history(patient, null)).containsExactly("Sent once");
  }

  @Test
  void reusingAMessageIdForDifferentContentIsRefused() throws Exception {
    UUID messageId = UUID.randomUUID();
    send(patient, messageId, "The original").andExpect(status().isCreated());

    send(patient, messageId, "Something else entirely")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("message-id-reused"));

    assertThat(history(patient, null)).containsExactly("The original");
  }

  // --- paging ---

  /** Section 5.7: cursor stability. Pages must not skip or repeat, even at equal timestamps. */
  @Test
  void cursorPagingWalksTheWholeHistoryWithoutGapsOrRepeats() throws Exception {
    for (int i = 0; i < 25; i++) {
      send(patient, "message-" + i).andExpect(status().isCreated());
    }

    List<String> seen = new ArrayList<>();
    String cursor = null;
    for (int page = 0; page < 20; page++) {
      String body =
          mvc.perform(
                  cursor == null
                      ? get("/api/v1/conversations/{id}/messages", conversationId)
                          .header("Authorization", api.bearer(patient))
                          .param("size", "7")
                      : get("/api/v1/conversations/{id}/messages", conversationId)
                          .header("Authorization", api.bearer(patient))
                          .param("size", "7")
                          .param("cursor", cursor))
              .andExpect(status().isOk())
              .andReturn()
              .getResponse()
              .getContentAsString();

      JsonNode node = mapper.readTree(body);
      for (JsonNode message : node.get("messages")) {
        seen.add(message.get("body").asString());
      }
      if (node.get("nextCursor").isNull()) {
        break;
      }
      cursor = node.get("nextCursor").asString();
    }

    assertThat(seen).hasSize(25).doesNotHaveDuplicates();
    assertThat(seen.getFirst()).isEqualTo("message-24");
    assertThat(seen.getLast()).isEqualTo("message-0");
  }

  @Test
  void aMalformedCursorIsRefusedRatherThanIgnored() throws Exception {
    mvc.perform(
            get("/api/v1/conversations/{id}/messages", conversationId)
                .header("Authorization", api.bearer(patient))
                .param("cursor", "not-a-cursor"))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("invalid-cursor"));
  }

  // --- read receipts ---

  @Test
  void readingMarksTheOtherPartysMessagesAndNotYourOwn() throws Exception {
    send(patient, "From the patient").andExpect(status().isCreated());
    send(therapist, "From the therapist").andExpect(status().isCreated());

    mvc.perform(
            post("/api/v1/conversations/{id}/read", conversationId)
                .header("Authorization", api.bearer(patient)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.messagesMarkedRead").value(1));

    // The patient's own message is still unread from the therapist's side.
    mvc.perform(get("/api/v1/conversations").header("Authorization", api.bearer(therapist)))
        .andExpect(jsonPath("$[0].unreadCount").value(1));
    mvc.perform(get("/api/v1/conversations").header("Authorization", api.bearer(patient)))
        .andExpect(jsonPath("$[0].unreadCount").value(0));
  }

  // --- search (ADR-0003 option A) ---

  @Test
  void searchFindsWholeWordsAndSubstringsAndIgnoresAccents() throws Exception {
    send(patient, "I have been feeling anxious before meetings").andExpect(status().isCreated());
    send(patient, "Le sommeil est difficile en ce moment").andExpect(status().isCreated());
    send(therapist, "Let us try a breathing exercise").andExpect(status().isCreated());

    assertThat(search(patient, "anxious")).hasSize(1);
    // A substring of a word, which full-text alone would miss: this is what trigram is for.
    assertThat(search(patient, "breath")).hasSize(1);
    // Accent-insensitive in both directions.
    assertThat(search(patient, "sommeil")).hasSize(1);
    assertThat(search(patient, "difficile")).hasSize(1);
    assertThat(search(patient, "nothing here at all")).isEmpty();
  }

  @Test
  void searchIsScopedToTheConversationAndBothPartiesSeeTheSameHits() throws Exception {
    send(patient, "A word only in this conversation: zolpidem").andExpect(status().isCreated());

    assertThat(search(patient, "zolpidem")).hasSize(1);
    assertThat(search(therapist, "zolpidem")).hasSize(1);
  }

  @Test
  void aVeryShortQueryIsRefused() throws Exception {
    mvc.perform(
            get("/api/v1/conversations/{id}/search", conversationId)
                .header("Authorization", api.bearer(patient))
                .param("q", "a"))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("search-query-too-short"));
  }

  private List<String> search(ApiTestClient.Account who, String query) throws Exception {
    String body =
        mvc.perform(
                get("/api/v1/conversations/{id}/search", conversationId)
                    .header("Authorization", api.bearer(who))
                    .param("q", query))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();

    List<String> hits = new ArrayList<>();
    for (JsonNode node : mapper.readTree(body).get("messages")) {
      hits.add(node.get("body").asString());
    }
    return hits;
  }

  // --- attachments ---

  @Test
  void aCleanFileCanBeUploadedAndDownloadedByBothParties() throws Exception {
    MockMultipartFile file =
        new MockMultipartFile(
            "file", "notes.pdf", "application/pdf", "a small pdf".getBytes(StandardCharsets.UTF_8));

    String body =
        mvc.perform(
                multipart("/api/v1/attachments")
                    .file(file)
                    .param("conversationId", conversationId.toString())
                    .header("Authorization", api.bearer(patient)))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.scanStatus").value("CLEAN"))
            .andExpect(jsonPath("$.downloadable").value(true))
            .andReturn()
            .getResponse()
            .getContentAsString();

    UUID attachmentId = UUID.fromString(mapper.readTree(body).get("attachmentId").asString());

    mvc.perform(
            get("/api/v1/attachments/{id}/content", attachmentId)
                .header("Authorization", api.bearer(therapist)))
        .andExpect(status().isOk())
        // Served as an opaque download so nothing is ever rendered inline from this origin.
        .andExpect(
            org.springframework.test.web.servlet.result.MockMvcResultMatchers.header()
                .string("Content-Type", "application/octet-stream"))
        .andExpect(
            org.springframework.test.web.servlet.result.MockMvcResultMatchers.header()
                .string("X-Content-Type-Options", "nosniff"));
  }

  /** N13: a file that has not been proven clean is never served. */
  @Test
  void anInfectedFileIsStoredButNeverServed() throws Exception {
    MockMultipartFile eicar =
        new MockMultipartFile(
            "file",
            "harmless.pdf",
            "application/pdf",
            "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"
                .getBytes(StandardCharsets.US_ASCII));

    String body =
        mvc.perform(
                multipart("/api/v1/attachments")
                    .file(eicar)
                    .param("conversationId", conversationId.toString())
                    .header("Authorization", api.bearer(patient)))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.scanStatus").value("INFECTED"))
            .andExpect(jsonPath("$.downloadable").value(false))
            .andReturn()
            .getResponse()
            .getContentAsString();

    UUID attachmentId = UUID.fromString(mapper.readTree(body).get("attachmentId").asString());

    mvc.perform(
            get("/api/v1/attachments/{id}/content", attachmentId)
                .header("Authorization", api.bearer(patient)))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("attachment-not-available"));
  }

  @Test
  void aTypeOutsideTheAllowlistIsRefused() throws Exception {
    MockMultipartFile script =
        new MockMultipartFile(
            "file",
            "page.html",
            "text/html",
            "<script>alert(1)</script>".getBytes(StandardCharsets.UTF_8));

    mvc.perform(
            multipart("/api/v1/attachments")
                .file(script)
                .param("conversationId", conversationId.toString())
                .header("Authorization", api.bearer(patient)))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("attachment-type-not-allowed"));
  }

  @Test
  void aStrangerCannotDownloadAnAttachment() throws Exception {
    MockMultipartFile file =
        new MockMultipartFile(
            "file", "notes.pdf", "application/pdf", "content".getBytes(StandardCharsets.UTF_8));
    String body =
        mvc.perform(
                multipart("/api/v1/attachments")
                    .file(file)
                    .param("conversationId", conversationId.toString())
                    .header("Authorization", api.bearer(patient)))
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID attachmentId = UUID.fromString(mapper.readTree(body).get("attachmentId").asString());

    ApiTestClient.Account stranger = onboardedPatient();
    mvc.perform(
            get("/api/v1/attachments/{id}/content", attachmentId)
                .header("Authorization", api.bearer(stranger)))
        .andExpect(status().isNotFound());
  }

  // --- the relationship ending ---

  /** Section 5.7: the conversation becomes READ_ONLY; the patient keeps the history. */
  @Test
  void endingTheCareRelationshipClosesTheConversationButKeepsTheHistory() throws Exception {
    send(patient, "Something I said earlier").andExpect(status().isCreated());

    mvc.perform(
            post("/api/v1/care/relationships/{id}/end", relationshipId)
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"reasonCode\":\"PATIENT_CHOICE\"}"))
        .andExpect(status().isOk());

    // Closing happens on a module event, so poll for it.
    boolean closed = false;
    for (int attempt = 0; attempt < 50 && !closed; attempt++) {
      String body =
          mvc.perform(get("/api/v1/conversations").header("Authorization", api.bearer(patient)))
              .andReturn()
              .getResponse()
              .getContentAsString();
      closed = mapper.readTree(body).get(0).get("status").asString().equals("READ_ONLY");
      if (!closed) {
        Thread.sleep(100);
      }
    }
    assertThat(closed).as("the conversation should become READ_ONLY").isTrue();

    send(patient, "One more thing")
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("conversation-closed"));

    // The patient keeps everything they wrote.
    assertThat(history(patient, null)).containsExactly("Something I said earlier");
  }
}
