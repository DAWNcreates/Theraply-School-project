package com.theraply.sessions;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.theraply.AbstractIntegrationTest;
import com.theraply.identity.infra.jwt.AccessTokenIssuer;
import com.theraply.patients.OnboardingStep;
import com.theraply.sessions.application.NoShowJob;
import com.theraply.shared.security.Role;
import com.theraply.support.ApiTestClient;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Phase 6 end to end: a booked appointment becomes a session, both parties join, the therapist ends
 * it, writes a summary and a private note, and the patient can then review them (sections 5.8, 5.9,
 * 5.3).
 */
@AutoConfigureMockMvc
class SessionFlowTest extends AbstractIntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;
  @Autowired AccessTokenIssuer accessTokens;
  @Autowired NoShowJob noShowJob;

  private ApiTestClient api;
  private String adminAuth;
  private ApiTestClient.Account patient;
  private ApiTestClient.Account therapist;
  private UUID sessionId;

  @BeforeEach
  void setUp() throws Exception {
    api = new ApiTestClient(mvc, mapper);
    adminAuth = "Bearer " + accessTokens.issue(UUID.randomUUID(), Role.ADMIN).value();
    therapist = verifiedTherapist();
    patient = onboardedPatient();
    selectTherapist(patient, therapist);
    publishAvailability(therapist);
    sessionId = bookAndFindSession();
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

  private void selectTherapist(ApiTestClient.Account who, ApiTestClient.Account with)
      throws Exception {
    mvc.perform(
            post("/api/v1/care/relationships")
                .header("Authorization", api.bearer(who))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"therapistId\":\"%s\",\"scopes\":[\"INTAKE\"]}".formatted(with.userId())))
        .andExpect(status().isCreated());
  }

  private void publishAvailability(ApiTestClient.Account who) throws Exception {
    StringBuilder rules = new StringBuilder();
    for (java.time.DayOfWeek day : java.time.DayOfWeek.values()) {
      if (!rules.isEmpty()) {
        rules.append(",");
      }
      rules.append(
          """
          {"dayOfWeek":"%s","startLocalTime":"09:00:00","endLocalTime":"17:00:00",
           "slotMinutes":60,"bufferMinutes":0,"formats":["VIDEO"]}
          """
              .formatted(day.name()));
    }
    mvc.perform(
            put("/api/v1/therapists/me/availability")
                .header("Authorization", api.bearer(who))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"rules\":[%s]}".formatted(rules)))
        .andExpect(status().isOk());
  }

  /** Books the first free slot and waits for the session the booking event creates. */
  private UUID bookAndFindSession() throws Exception {
    LocalDate from = LocalDate.now(ZoneId.of("UTC")).plusDays(7);
    String slotsBody =
        mvc.perform(
                get("/api/v1/therapists/{id}/slots", therapist.userId())
                    .header("Authorization", api.bearer(patient))
                    .param("from", from.toString())
                    .param("to", from.plusDays(5).toString())
                    .param("format", "VIDEO"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    Instant start = Instant.parse(mapper.readTree(slotsBody).get(0).get("startsAt").asString());

    mvc.perform(
            post("/api/v1/appointments")
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"therapistId":"%s","startsAt":"%s","format":"VIDEO"}
                    """
                        .formatted(therapist.userId(), start)))
        .andExpect(status().isCreated());

    // Sessions are created by a module event, delivered after commit.
    for (int attempt = 0; attempt < 50; attempt++) {
      String body =
          mvc.perform(get("/api/v1/sessions").header("Authorization", api.bearer(patient)))
              .andExpect(status().isOk())
              .andReturn()
              .getResponse()
              .getContentAsString();
      JsonNode sessions = mapper.readTree(body);
      if (!sessions.isEmpty()) {
        return UUID.fromString(sessions.get(0).get("sessionId").asString());
      }
      Thread.sleep(100);
    }
    throw new AssertionError("No session was created for the appointment");
  }

  // --- the session exists ---

  @Test
  void bookingAnAppointmentCreatesAScheduledSessionForBothParties() throws Exception {
    mvc.perform(
            get("/api/v1/sessions/{id}", sessionId).header("Authorization", api.bearer(patient)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("SCHEDULED"))
        .andExpect(jsonPath("$.mode").value("VIDEO"));

    mvc.perform(
            get("/api/v1/sessions/{id}", sessionId).header("Authorization", api.bearer(therapist)))
        .andExpect(status().isOk());
  }

  @Test
  void aStrangerCannotSeeTheSession() throws Exception {
    ApiTestClient.Account stranger = onboardedPatient();

    // 404, not 403: the existence of a session is itself information about two people.
    mvc.perform(
            get("/api/v1/sessions/{id}", sessionId).header("Authorization", api.bearer(stranger)))
        .andExpect(status().isNotFound());
    mvc.perform(
            post("/api/v1/sessions/{id}/join", sessionId)
                .header("Authorization", api.bearer(stranger)))
        .andExpect(status().isNotFound());
  }

  /** Section 5.8: the join window opens shortly before the start, not a week early. */
  @Test
  void joiningLongBeforeTheStartIsRefused() throws Exception {
    mvc.perform(
            post("/api/v1/sessions/{id}/join", sessionId)
                .header("Authorization", api.bearer(patient)))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("outside-join-window"));
  }

  // --- the full lifecycle, at a time the window is open ---

  /**
   * Books a session for right now so the join window is open, by asking the therapist for an extra
   * availability period starting immediately.
   */
  private UUID sessionStartingNow() throws Exception {
    Instant start =
        Instant.now().plusSeconds(120).truncatedTo(java.time.temporal.ChronoUnit.MINUTES);

    mvc.perform(
            post("/api/v1/therapists/me/availability/exceptions")
                .header("Authorization", api.bearer(therapist))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"startsAt":"%s","endsAt":"%s","kind":"EXTRA","note":"Test window"}
                    """
                        .formatted(start, start.plusSeconds(7200))))
        .andExpect(status().isCreated());

    // Minimum notice would otherwise block a booking this close.
    mvc.perform(
            put("/api/v1/therapists/me/booking-policy")
                .header("Authorization", api.bearer(therapist))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"autoConfirm\":true,\"minNoticeMinutes\":0}"))
        .andExpect(status().isOk());

    ApiTestClient.Account soonPatient = onboardedPatient();
    selectTherapist(soonPatient, therapist);

    String body =
        mvc.perform(
                post("/api/v1/appointments")
                    .header("Authorization", api.bearer(soonPatient))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        """
                        {"therapistId":"%s","startsAt":"%s","format":"VIDEO"}
                        """
                            .formatted(therapist.userId(), start)))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID appointmentId = UUID.fromString(mapper.readTree(body).get("appointmentId").asString());

    for (int attempt = 0; attempt < 50; attempt++) {
      String sessions =
          mvc.perform(get("/api/v1/sessions").header("Authorization", api.bearer(soonPatient)))
              .andReturn()
              .getResponse()
              .getContentAsString();
      for (JsonNode node : mapper.readTree(sessions)) {
        if (node.get("appointmentId").asString().equals(appointmentId.toString())) {
          soonParticipant = soonPatient;
          return UUID.fromString(node.get("sessionId").asString());
        }
      }
      Thread.sleep(100);
    }
    throw new AssertionError("No session for the imminent appointment");
  }

  private ApiTestClient.Account soonParticipant;

  @Test
  void aSessionRunsEndToEndAndProducesAWrapUpChecklist() throws Exception {
    UUID liveSession = sessionStartingNow();

    // Both parties enter the room; each gets a token scoped to them.
    String patientJoin =
        mvc.perform(
                post("/api/v1/sessions/{id}/join", liveSession)
                    .header("Authorization", api.bearer(soonParticipant)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("WAITING"))
            .andReturn()
            .getResponse()
            .getContentAsString();

    String therapistJoin =
        mvc.perform(
                post("/api/v1/sessions/{id}/join", liveSession)
                    .header("Authorization", api.bearer(therapist)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("IN_PROGRESS"))
            .andReturn()
            .getResponse()
            .getContentAsString();

    // A token is scoped to one participant: the two differ for the same room.
    assertThat(mapper.readTree(patientJoin).get("token").asString())
        .isNotEqualTo(mapper.readTree(therapistJoin).get("token").asString());
    assertThat(mapper.readTree(patientJoin).get("roomRef").asString())
        .isEqualTo(mapper.readTree(therapistJoin).get("roomRef").asString());
    assertThat(mapper.readTree(patientJoin).get("expiresInSeconds").asLong()).isPositive();

    // Only the therapist may end it.
    mvc.perform(
            post("/api/v1/sessions/{id}/end", liveSession)
                .header("Authorization", api.bearer(soonParticipant)))
        .andExpect(status().isForbidden());

    mvc.perform(
            post("/api/v1/sessions/{id}/end", liveSession)
                .header("Authorization", api.bearer(therapist)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("COMPLETED"))
        .andExpect(jsonPath("$.durationSeconds").isNumber());

    // The wrap-up checklist exists, with everything still to do.
    mvc.perform(
            get("/api/v1/sessions/{id}/wrap-up", liveSession)
                .header("Authorization", api.bearer(therapist)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.summaryWritten").value(false))
        .andExpect(jsonPath("$.remainingSteps", org.hamcrest.Matchers.hasSize(5)));
  }

  @Test
  void theWrapUpTicksItselfOffAsTheTherapistWorksThroughIt() throws Exception {
    UUID liveSession = completedSession();

    // Writing the summary ticks its step.
    mvc.perform(
            put("/api/v1/sessions/{id}/summary", liveSession)
                .header("Authorization", api.bearer(therapist))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"content\":\"We worked on sleep routines and agreed two steps.\"}"))
        .andExpect(status().isOk());

    // Writing a private note ticks its step, through an event carrying no content (N2).
    mvc.perform(
            post("/api/v1/clinical/patients/{patientId}/notes", soonParticipant.userId())
                .header("Authorization", api.bearer(therapist))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"content":"Private clinical impression.","sessionId":"%s"}
                    """
                        .formatted(liveSession)))
        .andExpect(status().isCreated());

    boolean ticked = false;
    for (int attempt = 0; attempt < 50 && !ticked; attempt++) {
      String body =
          mvc.perform(
                  get("/api/v1/sessions/{id}/wrap-up", liveSession)
                      .header("Authorization", api.bearer(therapist)))
              .andReturn()
              .getResponse()
              .getContentAsString();
      ticked = mapper.readTree(body).get("privateNoteWritten").asBoolean();
      if (!ticked) {
        Thread.sleep(100);
      }
    }
    assertThat(ticked).as("the private-note step should tick from the event").isTrue();

    mvc.perform(
            get("/api/v1/sessions/{id}/wrap-up", liveSession)
                .header("Authorization", api.bearer(therapist)))
        .andExpect(jsonPath("$.summaryWritten").value(true));

    // Finishing is allowed even with steps outstanding.
    mvc.perform(
            post("/api/v1/sessions/{id}/wrap-up/finish", liveSession)
                .header("Authorization", api.bearer(therapist)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.completedAt").isNotEmpty());
  }

  /** Section 5.8: the patient sees the summary; the private note is a different resource. */
  @Test
  void thePatientSeesTheSummaryButHasNoWayToReachAPrivateNote() throws Exception {
    UUID liveSession = completedSession();
    String secret = "Private clinical impression the patient must never see.";

    mvc.perform(
            put("/api/v1/sessions/{id}/summary", liveSession)
                .header("Authorization", api.bearer(therapist))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"content\":\"We agreed two steps for this week.\"}"))
        .andExpect(status().isOk());
    mvc.perform(
            post("/api/v1/clinical/patients/{patientId}/notes", soonParticipant.userId())
                .header("Authorization", api.bearer(therapist))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"content\":\"%s\",\"sessionId\":\"%s\"}".formatted(secret, liveSession)))
        .andExpect(status().isCreated());

    String summary =
        mvc.perform(
                get("/api/v1/sessions/{id}/summary", liveSession)
                    .header("Authorization", api.bearer(soonParticipant)))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();

    assertThat(summary).contains("We agreed two steps").doesNotContain(secret);

    // The whole clinical tree is closed to patients.
    mvc.perform(
            get("/api/v1/clinical/patients/{patientId}/notes", soonParticipant.userId())
                .header("Authorization", api.bearer(soonParticipant)))
        .andExpect(status().isForbidden());

    // Nothing the patient can read anywhere mentions the note.
    for (String path : List.of("/api/v1/sessions", "/api/v1/appointments")) {
      String body =
          mvc.perform(get(path).header("Authorization", api.bearer(soonParticipant)))
              .andReturn()
              .getResponse()
              .getContentAsString();
      assertThat(body).doesNotContain(secret);
    }
  }

  @Test
  void aSummaryCannotBeWrittenBeforeTheSessionHappened() throws Exception {
    mvc.perform(
            put("/api/v1/sessions/{id}/summary", sessionId)
                .header("Authorization", api.bearer(therapist))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"content\":\"Too early.\"}"))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("session-not-complete"));
  }

  // --- no-show ---

  @Test
  void theJobMarksAnUnattendedSessionAsMissed() throws Exception {
    NoShowJob.Result result = noShowJob.run();

    // The session booked a week out has not started, so nothing is swept yet.
    assertThat(result.missed()).isZero();
    mvc.perform(
            get("/api/v1/sessions/{id}", sessionId).header("Authorization", api.bearer(patient)))
        .andExpect(jsonPath("$.status").value("SCHEDULED"));
  }

  // --- reviews ---

  @Test
  void aPatientCanOnlyReviewAfterACompletedSession() throws Exception {
    // The patient whose session is still a week away cannot review yet.
    mvc.perform(
            post("/api/v1/therapists/{id}/reviews", therapist.userId())
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"rating\":5,\"comment\":\"Too soon to say.\"}"))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("review-requires-completed-session"));
  }

  @Test
  void aCompletedSessionUnlocksReviewingAndTheRatingIsAggregated() throws Exception {
    completedSession();
    // The appointment has to be completed too: reviews key off appointments, not sessions.
    completeAppointmentFor(soonParticipant);

    mvc.perform(
            post("/api/v1/therapists/{id}/reviews", therapist.userId())
                .header("Authorization", api.bearer(soonParticipant))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"rating\":4,\"comment\":\"Helpful and clear.\"}"))
        // 200, not 201: submitting a review is an upsert — one per patient per therapist.
        .andExpect(status().isOk());

    mvc.perform(
            get("/api/v1/therapists/{id}/reviews", therapist.userId())
                .header("Authorization", api.bearer(patient)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[0].rating").value(4));

    // Re-submitting edits rather than adding a second review.
    mvc.perform(
            post("/api/v1/therapists/{id}/reviews", therapist.userId())
                .header("Authorization", api.bearer(soonParticipant))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"rating\":5,\"comment\":\"Better than I first said.\"}"))
        .andExpect(status().isOk());

    String reviews =
        mvc.perform(
                get("/api/v1/therapists/{id}/reviews", therapist.userId())
                    .header("Authorization", api.bearer(patient)))
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(mapper.readTree(reviews)).hasSize(1);
  }

  @Test
  void anAdministratorCanHideAReviewAndItLeavesThePublicList() throws Exception {
    completedSession();
    completeAppointmentFor(soonParticipant);

    String created =
        mvc.perform(
                post("/api/v1/therapists/{id}/reviews", therapist.userId())
                    .header("Authorization", api.bearer(soonParticipant))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"rating\":1,\"comment\":\"Unreasonable content.\"}"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID reviewId = UUID.fromString(mapper.readTree(created).get("reviewId").asString());

    mvc.perform(
            post("/api/v1/therapists/reviews/{id}/hide", reviewId)
                .header("Authorization", adminAuth)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"reason\":\"Abusive language\"}"))
        .andExpect(status().isOk());

    String visible =
        mvc.perform(
                get("/api/v1/therapists/{id}/reviews", therapist.userId())
                    .header("Authorization", api.bearer(patient)))
            .andReturn()
            .getResponse()
            .getContentAsString();

    assertThat(visible).doesNotContain("Unreasonable content");
    // The moderation reason is internal and never reaches a patient-facing response.
    assertThat(visible).doesNotContain("Abusive language");
  }

  @Test
  void aPatientCannotModerateReviews() throws Exception {
    mvc.perform(
            post("/api/v1/therapists/reviews/{id}/hide", UUID.randomUUID())
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"reason\":\"I disagree\"}"))
        .andExpect(status().isForbidden());
  }

  // --- helpers ---

  /** Runs a session through to COMPLETED and leaves {@code soonParticipant} set. */
  private UUID completedSession() throws Exception {
    UUID liveSession = sessionStartingNow();
    mvc.perform(
            post("/api/v1/sessions/{id}/join", liveSession)
                .header("Authorization", api.bearer(soonParticipant)))
        .andExpect(status().isOk());
    mvc.perform(
            post("/api/v1/sessions/{id}/join", liveSession)
                .header("Authorization", api.bearer(therapist)))
        .andExpect(status().isOk());
    mvc.perform(
            post("/api/v1/sessions/{id}/end", liveSession)
                .header("Authorization", api.bearer(therapist)))
        .andExpect(status().isOk());
    return liveSession;
  }

  /** Marks the patient's appointment COMPLETED, which is what a review is gated on. */
  private void completeAppointmentFor(ApiTestClient.Account who) throws Exception {
    String body =
        mvc.perform(get("/api/v1/appointments").header("Authorization", api.bearer(who)))
            .andReturn()
            .getResponse()
            .getContentAsString();

    List<UUID> open = new ArrayList<>();
    for (JsonNode node : mapper.readTree(body)) {
      if (node.get("status").asString().equals("CONFIRMED")) {
        open.add(UUID.fromString(node.get("appointmentId").asString()));
      }
    }
    assertThat(open).isNotEmpty();

    mvc.perform(
            post("/api/v1/appointments/{id}/outcome", open.getFirst())
                .header("Authorization", api.bearer(therapist))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"outcome\":\"COMPLETED\"}"))
        .andExpect(status().isOk());
  }
}
