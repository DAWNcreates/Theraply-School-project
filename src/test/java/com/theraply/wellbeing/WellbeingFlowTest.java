package com.theraply.wellbeing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.theraply.AbstractIntegrationTest;
import com.theraply.identity.infra.jwt.AccessTokenIssuer;
import com.theraply.patients.OnboardingStep;
import com.theraply.shared.security.Role;
import com.theraply.support.ApiTestClient;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Phase 7 end to end: journal sharing and revocation, check-ins and series, goals and activities,
 * and the worksheet lifecycle — each under the scope that governs it (section 5.10).
 */
@AutoConfigureMockMvc
class WellbeingFlowTest extends AbstractIntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;
  @Autowired AccessTokenIssuer accessTokens;
  @Autowired JdbcTemplate jdbc;

  private ApiTestClient api;
  private String adminAuth;
  private ApiTestClient.Account patient;
  private ApiTestClient.Account therapist;

  @BeforeEach
  void setUp() throws Exception {
    api = new ApiTestClient(mvc, mapper);
    adminAuth = "Bearer " + accessTokens.issue(UUID.randomUUID(), Role.ADMIN).value();
    therapist = verifiedTherapist();
    patient = onboardedPatient();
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
    grantConsent(auth, "THERAPIST_DATA_ACCESS");
    return account;
  }

  private void grantConsent(String auth, String type) throws Exception {
    mvc.perform(
            post("/api/v1/me/consents")
                .header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"type\":\"%s\"}".formatted(type)))
        .andExpect(status().isOk());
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

  /** Starts care with the given scopes, so scope enforcement can be exercised per sub-area. */
  private UUID startCare(String scopesJson) throws Exception {
    String body =
        mvc.perform(
                post("/api/v1/care/relationships")
                    .header("Authorization", api.bearer(patient))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        "{\"therapistId\":\"%s\",\"scopes\":%s}"
                            .formatted(therapist.userId(), scopesJson)))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return UUID.fromString(mapper.readTree(body).get("relationshipId").asString());
  }

  private UUID writeJournalEntry(String body) throws Exception {
    String response =
        mvc.perform(
                post("/api/v1/journal/entries")
                    .header("Authorization", api.bearer(patient))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        """
                        {"title":"A day","body":"%s","mood":4,"tags":["anxiety"]}
                        """
                            .formatted(body)))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return UUID.fromString(mapper.readTree(response).get("entryId").asString());
  }

  // --- journal (N3) ---

  @Test
  void aJournalEntryIsPrivateUntilItIsSharedAndPrivateAgainWhenRevoked() throws Exception {
    startCare("[\"INTAKE\"]");
    grantConsent(api.bearer(patient), "JOURNAL_SHARING");
    String secret = "Something I only want to say to myself for now.";
    UUID entryId = writeJournalEntry(secret);

    // Private: the therapist sees nothing, even with a care relationship.
    mvc.perform(
            get("/api/v1/journal/entries/{id}", entryId)
                .header("Authorization", api.bearer(therapist)))
        .andExpect(status().isNotFound());
    assertThat(sharedWithTherapist()).doesNotContain(secret);

    // Shared: visible to that therapist only.
    mvc.perform(
            post("/api/v1/journal/entries/{id}/share", entryId)
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"therapistId\":\"%s\"}".formatted(therapist.userId())))
        .andExpect(status().isCreated());

    mvc.perform(
            get("/api/v1/journal/entries/{id}", entryId)
                .header("Authorization", api.bearer(therapist)))
        .andExpect(status().isOk());
    assertThat(sharedWithTherapist()).contains(secret);

    // Revoked: private again, immediately.
    mvc.perform(
            delete("/api/v1/journal/entries/{id}/share/{therapistId}", entryId, therapist.userId())
                .header("Authorization", api.bearer(patient)))
        .andExpect(status().isNoContent());

    mvc.perform(
            get("/api/v1/journal/entries/{id}", entryId)
                .header("Authorization", api.bearer(therapist)))
        .andExpect(status().isNotFound());
    assertThat(sharedWithTherapist()).doesNotContain(secret);
  }

  /** The patient can see which of their own entries are shared, and nobody else's. */
  @Test
  void aPatientSeesWhichOfTheirEntriesAreShared() throws Exception {
    startCare("[\"INTAKE\"]");
    grantConsent(api.bearer(patient), "JOURNAL_SHARING");
    UUID shared = writeJournalEntry("Shared with my therapist.");
    UUID kept = writeJournalEntry("Kept to myself.");
    mvc.perform(
            post("/api/v1/journal/entries/{id}/share", shared)
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"therapistId\":\"%s\"}".formatted(therapist.userId())))
        .andExpect(status().isCreated());

    mvc.perform(get("/api/v1/journal/shares").header("Authorization", api.bearer(patient)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(1))
        .andExpect(jsonPath("$[0].entryId").value(shared.toString()))
        .andExpect(jsonPath("$[0].therapistId").value(therapist.userId().toString()))
        .andExpect(jsonPath("$[0].body").doesNotExist());
    assertThat(kept).isNotEqualTo(shared);

    // Another patient's list is their own, and empty.
    ApiTestClient.Account stranger = api.registerPatient();
    mvc.perform(get("/api/v1/journal/shares").header("Authorization", api.bearer(stranger)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(0));
  }

  /** A care scope does not open the journal: sharing is per entry (section 5.4). */
  @Test
  void grantingEveryCareScopeDoesNotRevealTheJournal() throws Exception {
    startCare("[\"INTAKE\",\"MOOD\",\"GOALS\",\"WORKSHEETS\",\"SESSION_SUMMARIES\"]");
    String secret = "Still mine alone.";
    writeJournalEntry(secret);

    assertThat(sharedWithTherapist()).doesNotContain(secret);
  }

  /** N4: withdrawing the journal-sharing consent revokes every share the patient made. */
  @Test
  void withdrawingTheJournalConsentRevokesEveryShare() throws Exception {
    startCare("[\"INTAKE\"]");
    grantConsent(api.bearer(patient), "JOURNAL_SHARING");
    String secret = "Shared for now.";
    UUID entryId = writeJournalEntry(secret);

    mvc.perform(
            post("/api/v1/journal/entries/{id}/share", entryId)
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"therapistId\":\"%s\"}".formatted(therapist.userId())))
        .andExpect(status().isCreated());
    assertThat(sharedWithTherapist()).contains(secret);

    mvc.perform(
            delete("/api/v1/me/consents/JOURNAL_SHARING")
                .header("Authorization", api.bearer(patient)))
        .andExpect(status().isNoContent());

    // The listener is asynchronous, so poll for the revocation.
    boolean revoked = false;
    for (int attempt = 0; attempt < 50 && !revoked; attempt++) {
      revoked = !sharedWithTherapist().contains(secret);
      if (!revoked) {
        Thread.sleep(100);
      }
    }
    assertThat(revoked).as("every share should be revoked with the consent").isTrue();

    // The entry itself survives: withdrawing a consent is not deleting a diary.
    mvc.perform(get("/api/v1/journal/entries").header("Authorization", api.bearer(patient)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$", org.hamcrest.Matchers.hasSize(1)));
  }

  @Test
  void sharingWithoutTheConsentIsRefused() throws Exception {
    startCare("[\"INTAKE\"]");
    UUID entryId = writeJournalEntry("No consent yet.");

    mvc.perform(
            post("/api/v1/journal/entries/{id}/share", entryId)
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"therapistId\":\"%s\"}".formatted(therapist.userId())))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("consent-required"));
  }

  @Test
  void aJournalBodyIsEncryptedAtRest() throws Exception {
    String secret = "A sentence that must not appear in the database in the clear.";
    UUID entryId = writeJournalEntry(secret);

    String stored =
        jdbc.queryForObject("select body from journal_entry where id = ?", String.class, entryId);

    assertThat(stored).startsWith("enc:v1:").doesNotContain(secret);
  }

  private String sharedWithTherapist() throws Exception {
    return mvc.perform(
            get("/api/v1/journal/patients/{id}/shared", patient.userId())
                .header("Authorization", api.bearer(therapist)))
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  // --- check-ins and series ---

  @Test
  void checkInsAreVisibleToTheTherapistOnlyWithTheMoodScope() throws Exception {
    startCare("[\"INTAKE\"]");
    recordCheckIn(5, Instant.now().minus(1, ChronoUnit.DAYS));

    // Without MOOD: 404, so the therapist cannot even learn that check-ins exist.
    mvc.perform(
            get("/api/v1/patients/{id}/checkins", patient.userId())
                .header("Authorization", api.bearer(therapist)))
        .andExpect(status().isNotFound());

    // The patient always sees their own.
    mvc.perform(
            get("/api/v1/patients/{id}/checkins", patient.userId())
                .header("Authorization", api.bearer(patient)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$", org.hamcrest.Matchers.hasSize(1)));
  }

  @Test
  void grantingTheMoodScopeRevealsCheckInsAndRevokingItHidesThemAgain() throws Exception {
    UUID relationshipId = startCare("[\"INTAKE\",\"MOOD\"]");
    recordCheckIn(6, Instant.now().minus(1, ChronoUnit.DAYS));

    mvc.perform(
            get("/api/v1/patients/{id}/checkins", patient.userId())
                .header("Authorization", api.bearer(therapist)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$", org.hamcrest.Matchers.hasSize(1)));

    mvc.perform(
            put("/api/v1/care/relationships/{id}/scopes", relationshipId)
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"scopes\":[\"INTAKE\"]}"))
        .andExpect(status().isOk());

    mvc.perform(
            get("/api/v1/patients/{id}/checkins", patient.userId())
                .header("Authorization", api.bearer(therapist)))
        .andExpect(status().isNotFound());
  }

  @Test
  void theSeriesBucketsCheckInsAndReportsMinimumAverageAndMaximum() throws Exception {
    Instant base = Instant.parse("2026-06-10T09:00:00Z");
    recordCheckIn(3, base);
    recordCheckIn(7, base.plus(2, ChronoUnit.HOURS));
    recordCheckIn(5, base.plus(1, ChronoUnit.DAYS));

    String body =
        mvc.perform(
                get("/api/v1/patients/{id}/progress/series", patient.userId())
                    .header("Authorization", api.bearer(patient))
                    .param("metric", "mood")
                    .param("bucket", "DAY")
                    .param("from", base.minus(1, ChronoUnit.DAYS).toString())
                    .param("to", base.plus(5, ChronoUnit.DAYS).toString()))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();

    JsonNode points = mapper.readTree(body).get("points");
    assertThat(points).hasSize(2);
    // Two check-ins on the first day: min 3, max 7, average 5.
    assertThat(points.get(0).get("min").asInt()).isEqualTo(3);
    assertThat(points.get(0).get("max").asInt()).isEqualTo(7);
    assertThat(points.get(0).get("average").asDouble()).isEqualTo(5.0);
    assertThat(points.get(0).get("sampleCount").asLong()).isEqualTo(2);
    assertThat(points.get(1).get("sampleCount").asLong()).isEqualTo(1);
  }

  @Test
  void anUnknownMetricIsRefusedRatherThanReachingTheDatabase() throws Exception {
    mvc.perform(
            get("/api/v1/patients/{id}/progress/series", patient.userId())
                .header("Authorization", api.bearer(patient))
                .param("metric", "mood; drop table check_in--")
                .param("bucket", "DAY")
                .param("from", Instant.now().minus(7, ChronoUnit.DAYS).toString())
                .param("to", Instant.now().toString()))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("unknown-metric"));
  }

  private void recordCheckIn(int mood, Instant at) throws Exception {
    mvc.perform(
            post("/api/v1/checkins")
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"mood\":%d,\"occurredAt\":\"%s\"}".formatted(mood, at)))
        .andExpect(status().isCreated());
  }

  // --- goals ---

  @Test
  void aGoalCarriesActivitiesAndLogsAndRollsThemUp() throws Exception {
    startCare("[\"INTAKE\",\"GOALS\"]");

    String goalBody =
        mvc.perform(
                post("/api/v1/goals")
                    .header("Authorization", api.bearer(patient))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"title\":\"Sleep better\",\"category\":\"SLEEP\"}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID goalId = UUID.fromString(mapper.readTree(goalBody).get("goalId").asString());

    String activityBody =
        mvc.perform(
                post("/api/v1/goals/{id}/activities", goalId)
                    .header("Authorization", api.bearer(patient))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        """
                        {"title":"No screens after ten","kind":"HABIT","recurrence":"DAILY",
                         "targetCount":7}
                        """))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID activityId = UUID.fromString(mapper.readTree(activityBody).get("activityId").asString());

    logActivity(activityId, "2026-06-10");
    logActivity(activityId, "2026-06-11");
    // Logging the same day twice is the same tick, not two.
    logActivity(activityId, "2026-06-11");

    String progress =
        mvc.perform(
                get("/api/v1/goals/{id}/progress", goalId)
                    .header("Authorization", api.bearer(patient))
                    .param("from", "2026-06-01T00:00:00Z")
                    .param("to", "2026-06-30T00:00:00Z"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();

    JsonNode rollUp = mapper.readTree(progress).get(0);
    assertThat(rollUp.get("completedCount").asLong()).isEqualTo(2);
    assertThat(rollUp.get("targetCount").asInt()).isEqualTo(7);
  }

  @Test
  void aHabitWithoutARecurrenceIsRefused() throws Exception {
    String goalBody =
        mvc.perform(
                post("/api/v1/goals")
                    .header("Authorization", api.bearer(patient))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"title\":\"Move more\"}"))
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID goalId = UUID.fromString(mapper.readTree(goalBody).get("goalId").asString());

    mvc.perform(
            post("/api/v1/goals/{id}/activities", goalId)
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"Walk\",\"kind\":\"HABIT\"}"))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("habit-needs-recurrence"));
  }

  @Test
  void goalsAreHiddenFromATherapistWithoutTheGoalsScope() throws Exception {
    startCare("[\"INTAKE\"]");
    mvc.perform(
            post("/api/v1/goals")
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"Private goal\"}"))
        .andExpect(status().isCreated());

    mvc.perform(
            get("/api/v1/patients/{id}/goals", patient.userId())
                .header("Authorization", api.bearer(therapist)))
        .andExpect(status().isNotFound());
  }

  private void logActivity(UUID activityId, String day) throws Exception {
    mvc.perform(
            post("/api/v1/activities/{id}/logs", activityId)
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"occurredOn\":\"%s\",\"completed\":true}".formatted(day)))
        .andExpect(status().isCreated());
  }
}
