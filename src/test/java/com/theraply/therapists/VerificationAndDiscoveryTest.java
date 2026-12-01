package com.theraply.therapists;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.theraply.AbstractIntegrationTest;
import com.theraply.admin.application.LicenceExpiryJob;
import com.theraply.identity.infra.jwt.AccessTokenIssuer;
import com.theraply.shared.security.Role;
import com.theraply.support.ApiTestClient;
import com.theraply.support.MutableClock;
import com.theraply.support.TestClockConfiguration;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.ObjectMapper;

/**
 * The Phase 2 acceptance path: a therapist registers, is verified by an administrator, becomes
 * discoverable, and disappears again when the licence expires.
 */
@AutoConfigureMockMvc
@Import(TestClockConfiguration.class)
class VerificationAndDiscoveryTest extends AbstractIntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;
  @Autowired MutableClock clock;
  @Autowired AccessTokenIssuer accessTokens;
  @Autowired LicenceExpiryJob expiryJob;

  private ApiTestClient api;
  private String adminAuth;

  @BeforeEach
  void setUp() {
    api = new ApiTestClient(mvc, mapper);
    clock.setTo(TestClockConfiguration.START);
    adminAuth = "Bearer " + accessTokens.issue(UUID.randomUUID(), Role.ADMIN).value();
  }

  private LocalDate today() {
    return LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC);
  }

  /** Fills in everything a therapist needs to be reviewable, and returns their account. */
  private ApiTestClient.Account onboardTherapist(LocalDate licenceExpiry) throws Exception {
    ApiTestClient.Account therapist = api.registerTherapist();
    String auth = api.bearer(therapist);

    mvc.perform(
            put("/api/v1/therapists/me/profile")
                .header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"displayName":"Dr Synthetic Example","bio":"Works with anxiety and sleep.",
                     "yearsExperience":8,"gender":"FEMALE",
                     "specializations":["ANXIETY","SLEEP"],"approaches":["CBT","MINDFULNESS"],
                     "languages":["en","fr"],"clientPopulations":["Adults"]}
                    """))
        .andExpect(status().isOk());

    mvc.perform(
            put("/api/v1/therapists/me/credentials")
                .header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"licenseNumber":"SYNTH-0001","licenseAuthority":"Example Board",
                     "licenseExpiresAt":"%s",
                     "credentials":[{"title":"MSc Clinical Psychology","institution":"Example University","year":2015}]}
                    """
                        .formatted(licenceExpiry)))
        .andExpect(status().isOk());

    mvc.perform(
            put("/api/v1/therapists/me/session-types")
                .header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"sessionTypes":[{"format":"VIDEO","durationMinutes":50,"priceMinor":6000,"currency":"EUR"}]}
                    """))
        .andExpect(status().isOk());

    return therapist;
  }

  /**
   * The open verification case for a therapist. Cases are opened by module events, which Modulith
   * delivers asynchronously after commit, so this polls briefly instead of assuming the listener
   * has already run.
   */
  private UUID openCaseId(UUID therapistId) throws Exception {
    AssertionError last = null;
    for (int attempt = 0; attempt < 50; attempt++) {
      try {
        return findOpenCaseId(therapistId);
      } catch (AssertionError e) {
        last = e;
        Thread.sleep(100);
      }
    }
    throw last;
  }

  /** The case as it stands right now, with the licence date the therapist last submitted. */
  private UUID findOpenCaseId(UUID therapistId) throws Exception {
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

    var content = mapper.readTree(body).get("content");
    for (var node : content) {
      if (node.get("therapistId").asString().equals(therapistId.toString())) {
        return UUID.fromString(node.get("id").asString());
      }
    }
    throw new AssertionError("No open verification case for " + therapistId);
  }

  /** Waits until the open case carries a licence date, which the credentials event supplies. */
  private UUID caseReadyForDecision(UUID therapistId) throws Exception {
    for (int attempt = 0; attempt < 50; attempt++) {
      UUID caseId = openCaseId(therapistId);
      String body =
          mvc.perform(
                  get("/api/v1/admin/therapists/verification/{id}", caseId)
                      .header("Authorization", adminAuth))
              .andReturn()
              .getResponse()
              .getContentAsString();
      if (!mapper.readTree(body).get("licenseExpiresAt").isNull()) {
        return caseId;
      }
      Thread.sleep(100);
    }
    throw new AssertionError(
        "Verification case for " + therapistId + " never received a licence date");
  }

  private ResultActions approve(UUID caseId) throws Exception {
    mvc.perform(
            post("/api/v1/admin/therapists/verification/{id}/start-review", caseId)
                .header("Authorization", adminAuth))
        .andExpect(status().isOk());
    return mvc.perform(
        post("/api/v1/admin/therapists/verification/{id}/approve", caseId)
            .header("Authorization", adminAuth)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"notes\":\"Licence checked against the register.\"}"));
  }

  private boolean appearsInDiscovery(UUID therapistId, ApiTestClient.Account viewer)
      throws Exception {
    String body =
        mvc.perform(
                get("/api/v1/therapists")
                    .header("Authorization", api.bearer(viewer))
                    .param("size", "100"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return body.contains(therapistId.toString());
  }

  @Test
  void aTherapistIsInvisibleUntilAnAdministratorVerifiesThem() throws Exception {
    ApiTestClient.Account patient = api.registerPatient();
    ApiTestClient.Account therapist = onboardTherapist(today().plusYears(1));

    assertThat(appearsInDiscovery(therapist.userId(), patient)).isFalse();
    mvc.perform(
            get("/api/v1/therapists/{id}", therapist.userId())
                .header("Authorization", api.bearer(patient)))
        .andExpect(status().isNotFound());

    approve(caseReadyForDecision(therapist.userId())).andExpect(status().isOk());

    assertThat(appearsInDiscovery(therapist.userId(), patient)).isTrue();
    mvc.perform(
            get("/api/v1/therapists/{id}", therapist.userId())
                .header("Authorization", api.bearer(patient)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.displayName").value("Dr Synthetic Example"));
  }

  /** Approval also promotes the account from PENDING, which is what lets the therapist act. */
  @Test
  void approvalActivatesTheTherapistsAccount() throws Exception {
    ApiTestClient.Account therapist = onboardTherapist(today().plusYears(1));
    mvc.perform(
            get("/api/v1/admin/users/{id}", therapist.userId()).header("Authorization", adminAuth))
        .andExpect(jsonPath("$.status").value("PENDING"));

    approve(caseReadyForDecision(therapist.userId())).andExpect(status().isOk());

    mvc.perform(
            get("/api/v1/admin/users/{id}", therapist.userId()).header("Authorization", adminAuth))
        .andExpect(jsonPath("$.status").value("ACTIVE"));
  }

  @Test
  void thePublicProfileNeverRevealsLicenceDetails() throws Exception {
    ApiTestClient.Account patient = api.registerPatient();
    ApiTestClient.Account therapist = onboardTherapist(today().plusYears(1));
    approve(caseReadyForDecision(therapist.userId()));

    String body =
        mvc.perform(
                get("/api/v1/therapists/{id}", therapist.userId())
                    .header("Authorization", api.bearer(patient)))
            .andReturn()
            .getResponse()
            .getContentAsString();

    assertThat(body).doesNotContain("SYNTH-0001").doesNotContain("licenseNumber");
  }

  @Test
  void anExpiredLicenceRemovesTheTherapistFromDiscovery() throws Exception {
    ApiTestClient.Account patient = api.registerPatient();
    ApiTestClient.Account therapist = onboardTherapist(today().plusDays(3));
    approve(caseReadyForDecision(therapist.userId()));
    assertThat(appearsInDiscovery(therapist.userId(), patient)).isTrue();

    clock.advance(Duration.ofDays(5));
    LicenceExpiryJob.Result result = expiryJob.run();

    assertThat(result.expired()).isEqualTo(1);
    assertThat(appearsInDiscovery(therapist.userId(), patient)).isFalse();
  }

  @Test
  void aLicenceExpiringSoonIsWarnedAboutButStaysVisible() throws Exception {
    ApiTestClient.Account patient = api.registerPatient();
    ApiTestClient.Account therapist = onboardTherapist(today().plusDays(20));
    approve(caseReadyForDecision(therapist.userId()));

    LicenceExpiryJob.Result result = expiryJob.run();

    assertThat(result.expired()).isZero();
    assertThat(result.warned()).isPositive();
    assertThat(appearsInDiscovery(therapist.userId(), patient)).isTrue();
  }

  @Test
  void aTherapistWithAnAlreadyExpiredLicenceCannotBeApproved() throws Exception {
    ApiTestClient.Account therapist = onboardTherapist(today().minusDays(1));

    approve(caseReadyForDecision(therapist.userId()))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("licence-not-current"));
  }

  @Test
  void changingCredentialsRevokesVerificationAndReopensACase() throws Exception {
    ApiTestClient.Account patient = api.registerPatient();
    ApiTestClient.Account therapist = onboardTherapist(today().plusYears(1));
    approve(caseReadyForDecision(therapist.userId()));
    assertThat(appearsInDiscovery(therapist.userId(), patient)).isTrue();

    mvc.perform(
            put("/api/v1/therapists/me/credentials")
                .header("Authorization", api.bearer(therapist))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"licenseNumber":"SYNTH-0002","licenseAuthority":"Example Board",
                     "licenseExpiresAt":"%s","credentials":[]}
                    """
                        .formatted(today().plusYears(2))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.verificationStatus").value("PENDING"));

    assertThat(appearsInDiscovery(therapist.userId(), patient)).isFalse();
    // A fresh case is waiting for review.
    assertThat(openCaseId(therapist.userId())).isNotNull();
  }

  @Test
  void aTherapistWhoStopsAcceptingPatientsDisappearsFromDiscovery() throws Exception {
    ApiTestClient.Account patient = api.registerPatient();
    ApiTestClient.Account therapist = onboardTherapist(today().plusYears(1));
    approve(caseReadyForDecision(therapist.userId()));

    mvc.perform(
            put("/api/v1/therapists/me/accepting-patients")
                .header("Authorization", api.bearer(therapist))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"acceptingNewPatients\":false}"))
        .andExpect(status().isOk());

    assertThat(appearsInDiscovery(therapist.userId(), patient)).isFalse();
  }

  @Test
  void discoveryFiltersOnSpecialisationLanguageFormatAndPrice() throws Exception {
    ApiTestClient.Account patient = api.registerPatient();
    ApiTestClient.Account therapist = onboardTherapist(today().plusYears(1));
    approve(caseReadyForDecision(therapist.userId()));
    String auth = api.bearer(patient);

    assertThat(searchIds(auth, "concerns", "ANXIETY")).contains(therapist.userId().toString());
    assertThat(searchIds(auth, "concerns", "GRIEF")).doesNotContain(therapist.userId().toString());
    assertThat(searchIds(auth, "languages", "fr")).contains(therapist.userId().toString());
    assertThat(searchIds(auth, "languages", "de")).doesNotContain(therapist.userId().toString());
    assertThat(searchIds(auth, "formats", "VIDEO")).contains(therapist.userId().toString());
    assertThat(searchIds(auth, "formats", "TEXT")).doesNotContain(therapist.userId().toString());
    assertThat(searchIds(auth, "maxPriceMinor", "7000")).contains(therapist.userId().toString());
    assertThat(searchIds(auth, "maxPriceMinor", "5000"))
        .doesNotContain(therapist.userId().toString());
  }

  @Test
  void aRejectedTherapistIsNotDiscoverable() throws Exception {
    ApiTestClient.Account patient = api.registerPatient();
    ApiTestClient.Account therapist = onboardTherapist(today().plusYears(1));
    UUID caseId = openCaseId(therapist.userId());

    mvc.perform(
            post("/api/v1/admin/therapists/verification/{id}/reject", caseId)
                .header("Authorization", adminAuth)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"reasonCode\":\"LICENCE_UNREADABLE\",\"notes\":\"Document illegible.\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("REJECTED"));

    assertThat(appearsInDiscovery(therapist.userId(), patient)).isFalse();
  }

  @Test
  void aTherapistCannotReachTheAdminVerificationApi() throws Exception {
    ApiTestClient.Account therapist = onboardTherapist(today().plusYears(1));

    mvc.perform(
            get("/api/v1/admin/therapists/verification")
                .header("Authorization", api.bearer(therapist)))
        .andExpect(status().isForbidden());
  }

  @Test
  void aPatientCannotEditATherapistProfile() throws Exception {
    ApiTestClient.Account patient = api.registerPatient();

    mvc.perform(
            put("/api/v1/therapists/me/profile")
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"displayName\":\"Not a therapist\"}"))
        .andExpect(status().isForbidden());
  }

  private String searchIds(String auth, String param, String value) throws Exception {
    return mvc.perform(
            get("/api/v1/therapists")
                .header("Authorization", auth)
                .param(param, value)
                .param("size", "100"))
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getContentAsString();
  }
}
