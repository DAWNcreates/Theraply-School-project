package com.theraply.care;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.theraply.AbstractIntegrationTest;
import com.theraply.care.application.CareRelationshipService;
import com.theraply.identity.infra.jwt.AccessTokenIssuer;
import com.theraply.patients.OnboardingStep;
import com.theraply.shared.security.Role;
import com.theraply.support.ApiTestClient;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Phase 3's acceptance path end to end: a patient is matched with therapists, chooses one, changes
 * what they share, and switches — with the previous therapist's access gone the moment they do
 * (sections 5.4, 5.5, 6.1).
 */
@AutoConfigureMockMvc
class CareAndMatchingFlowTest extends AbstractIntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;
  @Autowired AccessTokenIssuer accessTokens;
  @Autowired CareAccessPolicy accessPolicy;
  @Autowired CareApi careApi;
  @Autowired CareRelationshipService careService;
  @Autowired org.springframework.jdbc.core.JdbcTemplate jdbc;

  private ApiTestClient api;
  private String adminAuth;
  private ApiTestClient.Account patient;

  @BeforeEach
  void setUp() throws Exception {
    api = new ApiTestClient(mvc, mapper);
    adminAuth = "Bearer " + accessTokens.issue(UUID.randomUUID(), Role.ADMIN).value();
    patient = onboardedPatient();
  }

  // --- fixtures ---

  /** A patient who finished onboarding and agreed to their therapist reading shared data. */
  private ApiTestClient.Account onboardedPatient() throws Exception {
    ApiTestClient.Account account = api.registerPatient();
    String auth = api.bearer(account);

    step(auth, OnboardingStep.ABOUT_YOU, "{\"ageRange\":\"AGE_25_34\"}");
    step(
        auth,
        OnboardingStep.CONCERNS,
        "{\"concerns\":[\"ANXIETY\",\"SLEEP\"],\"goalNotes\":\"I want to sleep through the night.\"}");
    step(auth, OnboardingStep.GOALS, "{\"goals\":[\"IMPROVE_SLEEP\"]}");
    step(
        auth,
        OnboardingStep.THERAPIST_PREFERENCES,
        """
        {"preferredGender":"FEMALE","genderStrength":"PREFER","languages":["fr"],
         "languageStrength":"PREFER","approaches":["CBT"]}
        """);
    step(
        auth,
        OnboardingStep.SESSION_PREFERENCES,
        "{\"formats\":[\"VIDEO\"],\"communicationStyle\":\"GENTLE\"}");

    mvc.perform(post("/api/v1/patients/me/onboarding/complete").header("Authorization", auth))
        .andExpect(status().isOk());

    grantSharingConsent(auth);
    return account;
  }

  private void grantSharingConsent(String auth) throws Exception {
    mvc.perform(
            post("/api/v1/me/consents")
                .header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"type\":\"THERAPIST_DATA_ACCESS\"}"))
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

  /** A therapist who has been verified by an administrator and is therefore discoverable. */
  private ApiTestClient.Account verifiedTherapist(String name, String concerns, long priceMinor)
      throws Exception {
    return verifiedTherapist(name, concerns, priceMinor, "\"fr\",\"en\"");
  }

  /**
   * The languages are a parameter because tests in this class share one database: giving a
   * therapist a language nobody else speaks, and then asking for it as a MUST, is the reliable way
   * to isolate a single therapist in a directory other tests keep adding to.
   */
  private ApiTestClient.Account verifiedTherapist(
      String name, String concerns, long priceMinor, String languages) throws Exception {
    ApiTestClient.Account therapist = api.registerTherapist();
    String auth = api.bearer(therapist);

    mvc.perform(
            put("/api/v1/therapists/me/profile")
                .header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"displayName":"%s","bio":"Synthetic profile for tests.","yearsExperience":8,
                     "gender":"FEMALE","specializations":[%s],"approaches":["CBT"],
                     "languages":[%s],"clientPopulations":["Adults"]}
                    """
                        .formatted(name, concerns, languages)))
        .andExpect(status().isOk());

    mvc.perform(
            put("/api/v1/therapists/me/credentials")
                .header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"licenseNumber":"SYNTH-%s","licenseAuthority":"Example Board",
                     "licenseExpiresAt":"2030-01-01","credentials":[]}
                    """
                        .formatted(UUID.randomUUID().toString().substring(0, 8))))
        .andExpect(status().isOk());

    mvc.perform(
            put("/api/v1/therapists/me/session-types")
                .header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"sessionTypes":[{"format":"VIDEO","durationMinutes":50,"priceMinor":%d,
                     "currency":"EUR"}]}
                    """
                        .formatted(priceMinor)))
        .andExpect(status().isOk());

    approve(therapist.userId());
    return therapist;
  }

  /** Verification cases are opened by an asynchronous module event, so this polls for the case. */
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
    assertThat(caseId).as("no reviewable verification case for %s", therapistId).isNotNull();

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

  private ResultActions startRelationship(
      ApiTestClient.Account who, UUID therapistId, String scopesJson) throws Exception {
    return mvc.perform(
        post("/api/v1/care/relationships")
            .header("Authorization", api.bearer(who))
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"therapistId\":\"%s\",\"scopes\":%s}".formatted(therapistId, scopesJson)));
  }

  private UUID startWith(UUID therapistId) throws Exception {
    String body =
        startRelationship(patient, therapistId, "[\"INTAKE\",\"GOALS\"]")
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return UUID.fromString(mapper.readTree(body).get("relationshipId").asString());
  }

  private JsonNode runMatching() throws Exception {
    String body =
        mvc.perform(
                post("/api/v1/matching/runs")
                    .header("Authorization", api.bearer(patient))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return mapper.readTree(body);
  }

  // --- matching ---

  @Test
  void aRunRecommendsDiscoverableTherapistsWithReasonsAndADisclaimer() throws Exception {
    // Danish is spoken by no other therapist in this class, so a MUST on it isolates this one.
    ApiTestClient.Account therapist =
        verifiedTherapist("Dr Anxiety", "\"ANXIETY\"", 6000, "\"da\"");

    String body =
        mvc.perform(
                post("/api/v1/matching/runs")
                    .header("Authorization", api.bearer(patient))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"preferredLanguages\":[\"da\"],\"languageStrength\":\"MUST\"}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    JsonNode run = mapper.readTree(body);

    assertThat(run.get("recommendations")).hasSize(1);
    JsonNode top = run.get("recommendations").get(0);
    assertThat(top.get("therapistId").asString()).isEqualTo(therapist.userId().toString());
    assertThat(top.get("rank").asInt()).isEqualTo(1);
    assertThat(top.get("reasons")).isNotEmpty();
    assertThat(top.get("factors").has("CONCERNS")).isTrue();
    // Section 6.1 step 4: never presented as a clinical judgment.
    assertThat(run.get("disclaimer").asString()).isNotBlank().contains("not a clinical assessment");
  }

  @Test
  void theSemanticAndAvailabilityFactorsAreAbsentUntilThoseSystemsExist() throws Exception {
    verifiedTherapist("Dr Anxiety", "\"ANXIETY\"", 6000);

    JsonNode factors = runMatching().get("recommendations").get(0).get("factors");

    // No embedding adapter is configured and scheduling does not exist yet; the run is still a
    // complete answer rather than one with two zeroed-out factors dragging every score down.
    assertThat(factors.has("SEMANTIC")).isFalse();
    assertThat(factors.has("AVAILABILITY")).isFalse();
    assertThat(factors.has("CONCERNS")).isTrue();
  }

  @Test
  void aRunIsStoredAndCanBeReadBackButOnlyByThePatientItBelongsTo() throws Exception {
    verifiedTherapist("Dr Anxiety", "\"ANXIETY\"", 6000);
    UUID runId = UUID.fromString(runMatching().get("runId").asString());

    mvc.perform(
            get("/api/v1/matching/runs/{id}", runId).header("Authorization", api.bearer(patient)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.algorithmVersion").value("v1"));

    ApiTestClient.Account stranger = onboardedPatient();
    mvc.perform(
            get("/api/v1/matching/runs/{id}", runId).header("Authorization", api.bearer(stranger)))
        .andExpect(status().isNotFound());
  }

  @Test
  void aBudgetOverrideChangesTheRankingWithoutTouchingTheStoredProfile() throws Exception {
    ApiTestClient.Account cheap = verifiedTherapist("Dr Affordable", "\"ANXIETY\"", 4000);
    verifiedTherapist("Dr Expensive", "\"ANXIETY\"", 20000);

    String body =
        mvc.perform(
                post("/api/v1/matching/runs")
                    .header("Authorization", api.bearer(patient))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"budgetMinor\":5000}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();

    JsonNode top = mapper.readTree(body).get("recommendations").get(0);
    assertThat(top.get("therapistId").asString()).isEqualTo(cheap.userId().toString());
    assertThat(top.get("factors").has("PRICE")).isTrue();

    // The profile itself is untouched: a run without the override has no price factor at all.
    assertThat(runMatching().get("recommendations").get(0).get("factors").has("PRICE")).isFalse();
  }

  @Test
  void aTherapistCannotRunMatching() throws Exception {
    ApiTestClient.Account therapist = api.registerTherapist();

    mvc.perform(
            post("/api/v1/matching/runs")
                .header("Authorization", api.bearer(therapist))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
        .andExpect(status().isForbidden());
  }

  // --- choosing a therapist ---

  @Test
  void choosingATherapistCreatesAnActiveRelationshipWithExactlyTheScopesSent() throws Exception {
    ApiTestClient.Account therapist = verifiedTherapist("Dr Anxiety", "\"ANXIETY\"", 6000);

    startRelationship(patient, therapist.userId(), "[\"INTAKE\",\"MOOD\"]")
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.status").value("ACTIVE"))
        .andExpect(
            jsonPath(
                "$.grantedScopes", org.hamcrest.Matchers.containsInAnyOrder("INTAKE", "MOOD")));

    assertThat(accessPolicy.canAccess(therapist.userId(), patient.userId(), SharingScope.INTAKE))
        .isTrue();
    assertThat(accessPolicy.canAccess(therapist.userId(), patient.userId(), SharingScope.MOOD))
        .isTrue();
    // Never granted: the therapist cannot see goals or session summaries.
    assertThat(accessPolicy.canAccess(therapist.userId(), patient.userId(), SharingScope.GOALS))
        .isFalse();
    assertThat(
            accessPolicy.canAccess(
                therapist.userId(), patient.userId(), SharingScope.SESSION_SUMMARIES))
        .isFalse();
  }

  @Test
  void aSecondTherapistIsRefusedWhileOneIsAlreadyActive() throws Exception {
    ApiTestClient.Account first = verifiedTherapist("Dr One", "\"ANXIETY\"", 6000);
    ApiTestClient.Account second = verifiedTherapist("Dr Two", "\"ANXIETY\"", 6000);
    startWith(first.userId());

    startRelationship(patient, second.userId(), "[\"INTAKE\"]")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("already-in-care"));
  }

  /**
   * The one-active-per-patient rule is enforced by a partial unique index rather than a
   * read-then-write check, because two requests arriving together would both pass the check.
   */
  @Test
  void twoSimultaneousSelectionsLeaveExactlyOneActiveRelationship() throws Exception {
    ApiTestClient.Account first = verifiedTherapist("Dr One", "\"ANXIETY\"", 6000);
    ApiTestClient.Account second = verifiedTherapist("Dr Two", "\"ANXIETY\"", 6000);

    int attempts = 6;
    CountDownLatch start = new CountDownLatch(1);
    AtomicInteger created = new AtomicInteger();
    AtomicInteger refused = new AtomicInteger();
    List<Callable<Void>> tasks = new ArrayList<>();

    for (int i = 0; i < attempts; i++) {
      UUID therapistId = (i % 2 == 0 ? first : second).userId();
      tasks.add(
          () -> {
            start.await();
            try {
              careService.start(patient.userId(), therapistId, Set.of(SharingScope.INTAKE));
              created.incrementAndGet();
            } catch (RuntimeException e) {
              refused.incrementAndGet();
            }
            return null;
          });
    }

    ExecutorService pool = Executors.newFixedThreadPool(attempts);
    try {
      List<Future<Void>> futures = new ArrayList<>();
      tasks.forEach(task -> futures.add(pool.submit(task)));
      start.countDown();
      for (Future<Void> future : futures) {
        future.get(30, TimeUnit.SECONDS);
      }
    } finally {
      pool.shutdownNow();
    }

    assertThat(created.get()).as("exactly one selection may succeed").isEqualTo(1);
    assertThat(refused.get()).isEqualTo(attempts - 1);
    assertThat(careApi.activeRelationshipOf(patient.userId())).isPresent();
  }

  @Test
  void anUnverifiedTherapistCannotBeChosen() throws Exception {
    ApiTestClient.Account unverified = api.registerTherapist();

    startRelationship(patient, unverified.userId(), "[\"INTAKE\"]")
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("therapist-unavailable"));
  }

  @Test
  void aPatientWhoHasNotFinishedOnboardingCannotChooseATherapist() throws Exception {
    ApiTestClient.Account therapist = verifiedTherapist("Dr Anxiety", "\"ANXIETY\"", 6000);
    ApiTestClient.Account fresh = api.registerPatient();
    grantSharingConsent(api.bearer(fresh));

    startRelationship(fresh, therapist.userId(), "[\"INTAKE\"]")
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("onboarding-incomplete"));
  }

  /** N4: sharing data with a therapist is gated on the consent that covers it. */
  @Test
  void scopesCannotBeGrantedWithoutTheDataAccessConsent() throws Exception {
    ApiTestClient.Account therapist = verifiedTherapist("Dr Anxiety", "\"ANXIETY\"", 6000);
    ApiTestClient.Account withoutConsent = onboardedPatient();

    mvc.perform(
            org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete(
                    "/api/v1/me/consents/THERAPIST_DATA_ACCESS")
                .header("Authorization", api.bearer(withoutConsent)))
        .andExpect(status().isNoContent());

    startRelationship(withoutConsent, therapist.userId(), "[\"INTAKE\"]")
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("consent-required"));

    // A relationship with nothing shared is still allowed: they can talk and book.
    startRelationship(withoutConsent, therapist.userId(), "[]").andExpect(status().isCreated());
  }

  // --- scopes ---

  @Test
  void revokingAScopeStopsAccessImmediately() throws Exception {
    ApiTestClient.Account therapist = verifiedTherapist("Dr Anxiety", "\"ANXIETY\"", 6000);
    UUID relationshipId = startWith(therapist.userId());

    assertThat(accessPolicy.canAccess(therapist.userId(), patient.userId(), SharingScope.GOALS))
        .isTrue();

    mvc.perform(
            put("/api/v1/care/relationships/{id}/scopes", relationshipId)
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"scopes\":[\"INTAKE\"]}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.grantedScopes", org.hamcrest.Matchers.contains("INTAKE")));

    assertThat(accessPolicy.canAccess(therapist.userId(), patient.userId(), SharingScope.GOALS))
        .isFalse();
    assertThat(accessPolicy.canAccess(therapist.userId(), patient.userId(), SharingScope.INTAKE))
        .isTrue();
  }

  @Test
  void aTherapistCannotChangeWhatThePatientShares() throws Exception {
    ApiTestClient.Account therapist = verifiedTherapist("Dr Anxiety", "\"ANXIETY\"", 6000);
    UUID relationshipId = startWith(therapist.userId());

    mvc.perform(
            put("/api/v1/care/relationships/{id}/scopes", relationshipId)
                .header("Authorization", api.bearer(therapist))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"scopes\":[\"INTAKE\",\"MOOD\",\"GOALS\",\"WORKSHEETS\"]}"))
        .andExpect(status().isForbidden());
  }

  @Test
  void anotherPatientCannotSeeOrChangeSomeoneElsesRelationship() throws Exception {
    ApiTestClient.Account therapist = verifiedTherapist("Dr Anxiety", "\"ANXIETY\"", 6000);
    UUID relationshipId = startWith(therapist.userId());
    ApiTestClient.Account stranger = onboardedPatient();

    // 404, not 403: the existence of the relationship is itself information.
    mvc.perform(
            put("/api/v1/care/relationships/{id}/scopes", relationshipId)
                .header("Authorization", api.bearer(stranger))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"scopes\":[\"INTAKE\"]}"))
        .andExpect(status().isNotFound());
  }

  /** N4: withdrawing the consent revokes the sharing even though the relationship survives. */
  @Test
  void withdrawingTheDataAccessConsentRevokesEveryScope() throws Exception {
    ApiTestClient.Account therapist = verifiedTherapist("Dr Anxiety", "\"ANXIETY\"", 6000);
    startWith(therapist.userId());
    assertThat(accessPolicy.canAccess(therapist.userId(), patient.userId(), SharingScope.INTAKE))
        .isTrue();

    mvc.perform(
            delete("/api/v1/me/consents/THERAPIST_DATA_ACCESS")
                .header("Authorization", api.bearer(patient)))
        .andExpect(status().isNoContent());

    // The policy denies as soon as the consent is gone, without waiting for the listener.
    assertThat(accessPolicy.canAccess(therapist.userId(), patient.userId(), SharingScope.INTAKE))
        .isFalse();
    assertThat(careApi.activeRelationshipOf(patient.userId())).isPresent();

    // The listener then clears the stored scopes too (asynchronous, after commit).
    boolean cleared = false;
    for (int attempt = 0; attempt < 50 && !cleared; attempt++) {
      cleared =
          careApi
              .activeRelationshipOf(patient.userId())
              .map(relationship -> relationship.grantedScopes().isEmpty())
              .orElse(false);
      if (!cleared) {
        Thread.sleep(100);
      }
    }
    assertThat(cleared).as("scopes are cleared when the consent is withdrawn").isTrue();
  }

  // --- ending and switching ---

  @Test
  void endingARelationshipRevokesAccessImmediately() throws Exception {
    ApiTestClient.Account therapist = verifiedTherapist("Dr Anxiety", "\"ANXIETY\"", 6000);
    UUID relationshipId = startWith(therapist.userId());

    mvc.perform(
            post("/api/v1/care/relationships/{id}/end", relationshipId)
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"reasonCode\":\"PATIENT_CHOICE\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("ENDED"));

    for (SharingScope scope : SharingScope.values()) {
      assertThat(accessPolicy.canAccess(therapist.userId(), patient.userId(), scope))
          .as("%s after ending", scope)
          .isFalse();
    }
    assertThat(accessPolicy.hasActiveRelationship(therapist.userId(), patient.userId())).isFalse();
    assertThat(careApi.activeRelationshipOf(patient.userId())).isEmpty();
  }

  @Test
  void aTherapistMayAlsoEndTheRelationship() throws Exception {
    ApiTestClient.Account therapist = verifiedTherapist("Dr Anxiety", "\"ANXIETY\"", 6000);
    UUID relationshipId = startWith(therapist.userId());

    mvc.perform(
            post("/api/v1/care/relationships/{id}/end", relationshipId)
                .header("Authorization", api.bearer(therapist))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"reasonCode\":\"TREATMENT_COMPLETE\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("ENDED"));
  }

  @Test
  void aRelationshipCannotBeEndedTwice() throws Exception {
    ApiTestClient.Account therapist = verifiedTherapist("Dr Anxiety", "\"ANXIETY\"", 6000);
    UUID relationshipId = startWith(therapist.userId());

    mvc.perform(
            post("/api/v1/care/relationships/{id}/end", relationshipId)
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
        .andExpect(status().isOk());

    mvc.perform(
            post("/api/v1/care/relationships/{id}/end", relationshipId)
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("relationship-already-ended"));
  }

  /** The heart of Phase 3: switching must revoke the old access and keep the patient's data. */
  @Test
  void switchingTherapistEndsTheOldAccessAtOnceAndStartsTheNewRelationship() throws Exception {
    ApiTestClient.Account oldTherapist = verifiedTherapist("Dr First", "\"ANXIETY\"", 6000);
    ApiTestClient.Account newTherapist = verifiedTherapist("Dr Second", "\"ANXIETY\"", 6000);
    startWith(oldTherapist.userId());

    String changeRequest =
        mvc.perform(
                post("/api/v1/matching/change-requests")
                    .header("Authorization", api.bearer(patient))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"reason\":\"I did not feel heard in our sessions.\"}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();

    JsonNode node = mapper.readTree(changeRequest);
    UUID requestId = UUID.fromString(node.get("request").get("requestId").asString());
    assertThat(node.get("run").get("recommendations")).isNotEmpty();

    mvc.perform(
            post("/api/v1/matching/change-requests/{id}/select", requestId)
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"therapistId\":\"%s\",\"scopes\":[\"INTAKE\"]}"
                        .formatted(newTherapist.userId())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("RESOLVED"));

    // The previous therapist is locked out of everything, immediately.
    for (SharingScope scope : SharingScope.values()) {
      assertThat(accessPolicy.canAccess(oldTherapist.userId(), patient.userId(), scope))
          .as("old therapist retains %s", scope)
          .isFalse();
    }
    assertThat(accessPolicy.canAccess(newTherapist.userId(), patient.userId(), SharingScope.INTAKE))
        .isTrue();
    assertThat(careApi.activeRelationshipOf(patient.userId()).orElseThrow().therapistId())
        .isEqualTo(newTherapist.userId());

    // The patient's own data survives the switch: their profile and snapshot are untouched.
    mvc.perform(get("/api/v1/patients/me/profile").header("Authorization", api.bearer(patient)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.onboardingComplete").value(true))
        .andExpect(jsonPath("$.concerns", org.hamcrest.Matchers.hasSize(2)));
  }

  /** Section 6.1 step 6: the stated reason is patient-private. */
  @Test
  void theReasonForLeavingIsNeverVisibleToEitherTherapist() throws Exception {
    String secret = "I did not feel heard in our sessions.";
    ApiTestClient.Account oldTherapist = verifiedTherapist("Dr First", "\"ANXIETY\"", 6000);
    ApiTestClient.Account newTherapist = verifiedTherapist("Dr Second", "\"ANXIETY\"", 6000);
    startWith(oldTherapist.userId());

    String created =
        mvc.perform(
                post("/api/v1/matching/change-requests")
                    .header("Authorization", api.bearer(patient))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"reason\":\"%s\"}".formatted(secret)))
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID requestId =
        UUID.fromString(mapper.readTree(created).get("request").get("requestId").asString());

    mvc.perform(
            post("/api/v1/matching/change-requests/{id}/select", requestId)
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"therapistId\":\"%s\"}".formatted(newTherapist.userId())))
        .andExpect(status().isOk());

    // The patient can read their own words back.
    assertThat(
            mvc.perform(
                    get("/api/v1/matching/change-requests")
                        .header("Authorization", api.bearer(patient)))
                .andReturn()
                .getResponse()
                .getContentAsString())
        .contains(secret);

    // Neither therapist has any endpoint that returns it, and the care view does not carry it.
    for (ApiTestClient.Account therapist : List.of(oldTherapist, newTherapist)) {
      assertThat(
              mvc.perform(
                      get("/api/v1/care/relationships/me")
                          .header("Authorization", api.bearer(therapist)))
                  .andReturn()
                  .getResponse()
                  .getContentAsString())
          .doesNotContain(secret);

      mvc.perform(
              get("/api/v1/matching/change-requests")
                  .header("Authorization", api.bearer(therapist)))
          .andExpect(status().isForbidden());
    }
  }

  @Test
  void theReasonIsEncryptedAtRest() throws Exception {
    String secret = "A sentence that must never appear in the database in the clear.";
    ApiTestClient.Account therapist = verifiedTherapist("Dr First", "\"ANXIETY\"", 6000);
    startWith(therapist.userId());

    mvc.perform(
            post("/api/v1/matching/change-requests")
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"reason\":\"%s\"}".formatted(secret)))
        .andExpect(status().isCreated());

    String stored =
        jdbc.queryForObject(
            "select reason from therapist_change_request where patient_id = ?",
            String.class,
            patient.userId());

    assertThat(stored).startsWith("enc:v1:").doesNotContain(secret);
  }

  @Test
  void aChangeRequestCanBeCancelledAndThenNotSelected() throws Exception {
    ApiTestClient.Account therapist = verifiedTherapist("Dr First", "\"ANXIETY\"", 6000);
    ApiTestClient.Account other = verifiedTherapist("Dr Second", "\"ANXIETY\"", 6000);
    startWith(therapist.userId());

    String created =
        mvc.perform(
                post("/api/v1/matching/change-requests")
                    .header("Authorization", api.bearer(patient))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{}"))
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID requestId =
        UUID.fromString(mapper.readTree(created).get("request").get("requestId").asString());

    mvc.perform(
            delete("/api/v1/matching/change-requests/{id}", requestId)
                .header("Authorization", api.bearer(patient)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("CANCELLED"));

    mvc.perform(
            post("/api/v1/matching/change-requests/{id}/select", requestId)
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"therapistId\":\"%s\"}".formatted(other.userId())))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("change-request-not-open"));

    // The original relationship is untouched by a cancelled request.
    assertThat(careApi.activeRelationshipOf(patient.userId()).orElseThrow().therapistId())
        .isEqualTo(therapist.userId());
  }

  @Test
  void aTherapistSeesTheirCaseloadAndNobodyElses() throws Exception {
    ApiTestClient.Account mine = verifiedTherapist("Dr Mine", "\"ANXIETY\"", 6000);
    ApiTestClient.Account theirs = verifiedTherapist("Dr Theirs", "\"ANXIETY\"", 6000);
    startWith(mine.userId());

    String caseload =
        mvc.perform(get("/api/v1/care/relationships/me").header("Authorization", api.bearer(mine)))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(caseload).contains(patient.userId().toString());

    String empty =
        mvc.perform(
                get("/api/v1/care/relationships/me").header("Authorization", api.bearer(theirs)))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(empty).doesNotContain(patient.userId().toString());
  }
}
