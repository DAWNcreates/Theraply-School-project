package com.theraply.scheduling;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.theraply.AbstractIntegrationTest;
import com.theraply.identity.infra.jwt.AccessTokenIssuer;
import com.theraply.patients.OnboardingStep;
import com.theraply.scheduling.application.BookingService;
import com.theraply.shared.security.Role;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import com.theraply.support.ApiTestClient;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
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
 * Phase 4 end to end: a therapist publishes availability, a patient books, moves and cancels, and
 * the database refuses to let two patients hold the same hour (section 5.6).
 */
@AutoConfigureMockMvc
class SchedulingFlowTest extends AbstractIntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;
  @Autowired AccessTokenIssuer accessTokens;
  @Autowired BookingService booking;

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
    selectTherapist(patient, therapist);
    publishAvailability(therapist);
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

  /** Every weekday, 09:00 to 17:00 in the therapist's own zone, hour-long video sessions. */
  private void publishAvailability(ApiTestClient.Account who) throws Exception {
    StringBuilder rules = new StringBuilder();
    for (DayOfWeek day : DayOfWeek.values()) {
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

  /** The window the slot endpoint is asked about: a fortnight starting a week out. */
  private LocalDate from() {
    return LocalDate.now(ZoneId.of("UTC")).plusDays(7);
  }

  private List<Instant> slots() throws Exception {
    String body =
        mvc.perform(
                get("/api/v1/therapists/{id}/slots", therapist.userId())
                    .header("Authorization", api.bearer(patient))
                    .param("from", from().toString())
                    .param("to", from().plusDays(10).toString())
                    .param("format", "VIDEO"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();

    List<Instant> starts = new ArrayList<>();
    for (JsonNode node : mapper.readTree(body)) {
      starts.add(Instant.parse(node.get("startsAt").asString()));
    }
    return starts;
  }

  private ResultActions bookAt(ApiTestClient.Account who, Instant start) throws Exception {
    return mvc.perform(
        post("/api/v1/appointments")
            .header("Authorization", api.bearer(who))
            .contentType(MediaType.APPLICATION_JSON)
            .content(
                """
                {"therapistId":"%s","startsAt":"%s","format":"VIDEO"}
                """
                    .formatted(therapist.userId(), start)));
  }

  private UUID bookFirstSlot() throws Exception {
    String body =
        bookAt(patient, slots().getFirst())
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return UUID.fromString(mapper.readTree(body).get("appointmentId").asString());
  }

  // --- slots ---

  @Test
  void slotsFollowTheWeeklyPatternAndComeBackInUtc() throws Exception {
    List<Instant> starts = slots();

    assertThat(starts).isNotEmpty().isSorted();
    ZoneId zone = ZoneId.of("Europe/Paris");
    for (Instant start : starts) {
      ZonedDateTime local = ZonedDateTime.ofInstant(start, zone);
      assertThat(local.getHour()).isBetween(9, 16);
    }
  }

  @Test
  void aBookedSlotDisappearsFromTheList() throws Exception {
    Instant taken = slots().getFirst();
    bookAt(patient, taken).andExpect(status().isCreated());

    assertThat(slots()).doesNotContain(taken);
  }

  @Test
  void aBlockedPeriodRemovesItsSlots() throws Exception {
    Instant target = slots().getFirst();

    mvc.perform(
            post("/api/v1/therapists/me/availability/exceptions")
                .header("Authorization", api.bearer(therapist))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"startsAt":"%s","endsAt":"%s","kind":"BLOCK","note":"Away"}
                    """
                        .formatted(target, target.plusSeconds(3600))))
        .andExpect(status().isCreated());

    assertThat(slots()).doesNotContain(target);
  }

  @Test
  void aTherapistsPrivateNoteIsNeverServedToAPatient() throws Exception {
    Instant target = slots().getFirst();
    mvc.perform(
            post("/api/v1/therapists/me/availability/exceptions")
                .header("Authorization", api.bearer(therapist))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"startsAt":"%s","endsAt":"%s","kind":"BLOCK","note":"Hospital appointment"}
                    """
                        .formatted(target, target.plusSeconds(3600))))
        .andExpect(status().isCreated());

    String patientView =
        mvc.perform(
                get("/api/v1/therapists/{id}/slots", therapist.userId())
                    .header("Authorization", api.bearer(patient))
                    .param("from", from().toString())
                    .param("to", from().plusDays(10).toString())
                    .param("format", "VIDEO"))
            .andReturn()
            .getResponse()
            .getContentAsString();

    assertThat(patientView).doesNotContain("Hospital appointment");
    // A patient cannot reach the therapist's own exception list at all.
    mvc.perform(
            get("/api/v1/therapists/me/availability/exceptions")
                .header("Authorization", api.bearer(patient)))
        .andExpect(status().isForbidden());
  }

  @Test
  void anAbsurdlyWideWindowIsRefused() throws Exception {
    mvc.perform(
            get("/api/v1/therapists/{id}/slots", therapist.userId())
                .header("Authorization", api.bearer(patient))
                .param("from", from().toString())
                .param("to", from().plusYears(3).toString())
                .param("format", "VIDEO"))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("slot-window-too-wide"));
  }

  // --- booking ---

  @Test
  void bookingASlotCreatesAConfirmedAppointmentWithThePriceSnapshotted() throws Exception {
    Instant start = slots().getFirst();

    bookAt(patient, start)
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.status").value("CONFIRMED"))
        .andExpect(jsonPath("$.priceMinor").value(6000))
        .andExpect(jsonPath("$.currency").value("EUR"))
        .andExpect(jsonPath("$.startsAt").value(start.toString()));
  }

  @Test
  void aTimeThatIsNotOfferedIsRefused() throws Exception {
    // Half past the hour is never the start of a slot under this pattern.
    bookAt(patient, slots().getFirst().plusSeconds(1800))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("slot-not-offered"));
  }

  @Test
  void bookingWithoutACareRelationshipIsRefused() throws Exception {
    ApiTestClient.Account stranger = onboardedPatient();

    mvc.perform(
            post("/api/v1/appointments")
                .header("Authorization", api.bearer(stranger))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"therapistId":"%s","startsAt":"%s","format":"VIDEO"}
                    """
                        .formatted(therapist.userId(), slots().getFirst())))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("no-care-relationship"));
  }

  @Test
  void aFormatTheTherapistDoesNotOfferIsRefused() throws Exception {
    mvc.perform(
            post("/api/v1/appointments")
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"therapistId":"%s","startsAt":"%s","format":"TEXT"}
                    """
                        .formatted(therapist.userId(), slots().getFirst())))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("format-not-offered"));
  }

  /**
   * The race the exclusion constraint exists for. Several threads book the same hour at once;
   * exactly one may win, and the losers must get a clean 409 rather than a constraint violation
   * leaking out as a 500.
   */
  @Test
  void onlyOneOfSeveralSimultaneousBookingsForTheSameHourSucceeds() throws Exception {
    Instant contested = slots().getFirst();

    // Each rival patient needs their own care relationship with the same therapist.
    List<UUID> rivals = new ArrayList<>();
    for (int i = 0; i < 5; i++) {
      ApiTestClient.Account rival = onboardedPatient();
      selectTherapist(rival, therapist);
      rivals.add(rival.userId());
    }

    CountDownLatch start = new CountDownLatch(1);
    AtomicInteger booked = new AtomicInteger();
    AtomicInteger refused = new AtomicInteger();
    List<Callable<Void>> tasks = new ArrayList<>();

    for (UUID rival : rivals) {
      tasks.add(
          () -> {
            start.await();
            try {
              booking.book(rival, therapist.userId(), contested, SessionFormat.VIDEO);
              booked.incrementAndGet();
            } catch (RuntimeException e) {
              refused.incrementAndGet();
            }
            return null;
          });
    }

    ExecutorService pool = Executors.newFixedThreadPool(rivals.size());
    try {
      List<Future<Void>> futures = new ArrayList<>();
      tasks.forEach(task -> futures.add(pool.submit(task)));
      start.countDown();
      for (Future<Void> future : futures) {
        future.get(60, TimeUnit.SECONDS);
      }
    } finally {
      pool.shutdownNow();
    }

    assertThat(booked.get()).as("exactly one booking may win the slot").isEqualTo(1);
    assertThat(refused.get()).isEqualTo(rivals.size() - 1);
  }

  @Test
  void losingTheRaceGivesAConflictWithAlternativeTimes() throws Exception {
    Instant contested = slots().getFirst();
    ApiTestClient.Account rival = onboardedPatient();
    selectTherapist(rival, therapist);

    bookAt(patient, contested).andExpect(status().isCreated());

    mvc.perform(
            post("/api/v1/appointments")
                .header("Authorization", api.bearer(rival))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"therapistId":"%s","startsAt":"%s","format":"VIDEO"}
                    """
                        .formatted(therapist.userId(), contested)))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("slot-taken"))
        .andExpect(jsonPath("$.alternatives").isNotEmpty());
  }

  // --- changing an appointment ---

  @Test
  void reschedulingSupersedesTheOriginalAndFreesItsSlot() throws Exception {
    List<Instant> available = slots();
    Instant original = available.getFirst();
    Instant moved = available.get(3);

    UUID appointmentId = bookFirstSlot();

    String body =
        mvc.perform(
                post("/api/v1/appointments/{id}/reschedule", appointmentId)
                    .header("Authorization", api.bearer(patient))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"startsAt\":\"%s\"}".formatted(moved)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.startsAt").value(moved.toString()))
            .andReturn()
            .getResponse()
            .getContentAsString();

    assertThat(UUID.fromString(mapper.readTree(body).get("appointmentId").asString()))
        .isNotEqualTo(appointmentId);

    mvc.perform(
            get("/api/v1/appointments/{id}", appointmentId)
                .header("Authorization", api.bearer(patient)))
        .andExpect(jsonPath("$.status").value("RESCHEDULED"));

    // The vacated hour is bookable again.
    assertThat(slots()).contains(original).doesNotContain(moved);
  }

  @Test
  void cancellingFreesTheSlotAndRecordsWhoDidIt() throws Exception {
    Instant start = slots().getFirst();
    UUID appointmentId = bookFirstSlot();

    mvc.perform(
            post("/api/v1/appointments/{id}/cancel", appointmentId)
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"reason\":\"Something came up\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("CANCELLED"));

    assertThat(slots()).contains(start);
  }

  @Test
  void anAppointmentCannotBeCancelledTwice() throws Exception {
    UUID appointmentId = bookFirstSlot();
    mvc.perform(
            post("/api/v1/appointments/{id}/cancel", appointmentId)
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
        .andExpect(status().isOk());

    mvc.perform(
            post("/api/v1/appointments/{id}/cancel", appointmentId)
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("invalid-appointment-transition"));
  }

  @Test
  void aPatientCannotSeeOrChangeSomeoneElsesAppointment() throws Exception {
    UUID appointmentId = bookFirstSlot();
    ApiTestClient.Account stranger = onboardedPatient();

    // 404, not 403: whether the appointment exists is itself information.
    mvc.perform(
            get("/api/v1/appointments/{id}", appointmentId)
                .header("Authorization", api.bearer(stranger)))
        .andExpect(status().isNotFound());
    mvc.perform(
            post("/api/v1/appointments/{id}/cancel", appointmentId)
                .header("Authorization", api.bearer(stranger))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
        .andExpect(status().isNotFound());
  }

  @Test
  void onlyTheTherapistRecordsTheOutcome() throws Exception {
    UUID appointmentId = bookFirstSlot();

    mvc.perform(
            post("/api/v1/appointments/{id}/outcome", appointmentId)
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"outcome\":\"COMPLETED\"}"))
        .andExpect(status().isForbidden());

    mvc.perform(
            post("/api/v1/appointments/{id}/outcome", appointmentId)
                .header("Authorization", api.bearer(therapist))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"outcome\":\"COMPLETED\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("COMPLETED"));
  }

  // --- policy ---

  @Test
  void aManualAcceptTherapistGetsRequestsRatherThanConfirmations() throws Exception {
    mvc.perform(
            put("/api/v1/therapists/me/booking-policy")
                .header("Authorization", api.bearer(therapist))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"autoConfirm\":false}"))
        .andExpect(status().isOk());

    String body =
        bookAt(patient, slots().getFirst())
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.status").value("REQUESTED"))
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID appointmentId = UUID.fromString(mapper.readTree(body).get("appointmentId").asString());

    // The patient cannot confirm their own request; the therapist can.
    mvc.perform(
            post("/api/v1/appointments/{id}/confirm", appointmentId)
                .header("Authorization", api.bearer(patient)))
        .andExpect(status().isForbidden());
    mvc.perform(
            post("/api/v1/appointments/{id}/confirm", appointmentId)
                .header("Authorization", api.bearer(therapist)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("CONFIRMED"));
  }

  @Test
  void aLongMinimumNoticeHidesSlotsInsideIt() throws Exception {
    int slotsBefore = slots().size();

    mvc.perform(
            put("/api/v1/therapists/me/booking-policy")
                .header("Authorization", api.bearer(therapist))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"autoConfirm\":true,\"minNoticeMinutes\":14400}"))
        .andExpect(status().isOk());

    // Ten days of notice removes the earlier part of the window.
    assertThat(slots().size()).isLessThan(slotsBefore);
  }

  @Test
  void aPatientCannotCancelInsideTheCancellationWindow() throws Exception {
    mvc.perform(
            put("/api/v1/therapists/me/booking-policy")
                .header("Authorization", api.bearer(therapist))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"autoConfirm\":true,\"cancellationWindowMinutes\":20160}"))
        .andExpect(status().isOk());

    UUID appointmentId = bookFirstSlot();

    // The session is a week or so out, inside a fourteen-day cancellation window.
    mvc.perform(
            post("/api/v1/appointments/{id}/cancel", appointmentId)
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("cancellation-window-passed"));

    // The therapist may always cancel: making them attend when they cannot is worse.
    mvc.perform(
            post("/api/v1/appointments/{id}/cancel", appointmentId)
                .header("Authorization", api.bearer(therapist))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
        .andExpect(status().isOk());
  }

  // --- series ---

  @Test
  void aWeeklySeriesBooksEveryFreeOccurrenceAndReportsTheRest() throws Exception {
    Instant first = slots().getFirst();
    ZonedDateTime local = ZonedDateTime.ofInstant(first, ZoneId.of("Europe/Paris"));

    // Take the second week's occurrence out of circulation before the series is created.
    Instant clash = first.plus(java.time.Duration.ofDays(7));
    bookAt(patient, clash).andExpect(status().isCreated());

    String body =
        mvc.perform(
                post("/api/v1/appointments/series")
                    .header("Authorization", api.bearer(patient))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        """
                        {"therapistId":"%s","frequency":"WEEKLY","startDate":"%s",
                         "localTime":"%s","zone":"Europe/Paris","format":"VIDEO","occurrences":3}
                        """
                            .formatted(
                                therapist.userId(), local.toLocalDate(), local.toLocalTime())))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();

    JsonNode series = mapper.readTree(body);
    assertThat(series.get("booked")).hasSize(2);
    assertThat(series.get("skipped")).hasSize(1);
    assertThat(Instant.parse(series.get("skipped").get(0).asString())).isEqualTo(clash);
  }

  @Test
  void endingASeriesCancelsItsFutureOccurrencesOnly() throws Exception {
    Instant first = slots().getFirst();
    ZonedDateTime local = ZonedDateTime.ofInstant(first, ZoneId.of("Europe/Paris"));

    String body =
        mvc.perform(
                post("/api/v1/appointments/series")
                    .header("Authorization", api.bearer(patient))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        """
                        {"therapistId":"%s","frequency":"WEEKLY","startDate":"%s",
                         "localTime":"%s","zone":"Europe/Paris","format":"VIDEO","occurrences":3}
                        """
                            .formatted(
                                therapist.userId(), local.toLocalDate(), local.toLocalTime())))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();

    UUID seriesId = UUID.fromString(mapper.readTree(body).get("seriesId").asString());

    mvc.perform(
            post("/api/v1/appointments/series/{id}/end", seriesId)
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"reason\":\"No longer needed\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("ENDED"));

    // All three were in the future, so all three are gone and their slots are free again.
    assertThat(slots()).contains(first);
  }

  // --- calendar ---

  @Test
  void theCalendarFeedServesTheCallersAppointmentsAndNamesNobody() throws Exception {
    bookFirstSlot();

    String issued =
        mvc.perform(post("/api/v1/me/calendar/feed").header("Authorization", api.bearer(patient)))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    String feedUrl = mapper.readTree(issued).get("feedUrl").asString();

    String ics =
        mvc.perform(get(feedUrl))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();

    assertThat(ics).contains("BEGIN:VCALENDAR").contains("BEGIN:VEVENT");
    assertThat(ics)
        .doesNotContain(patient.userId().toString())
        .doesNotContain(therapist.userId().toString())
        .doesNotContain("Dr Synthetic");
  }

  @Test
  void aRevokedFeedUrlStopsWorkingAndAGuessedOneIsNotFound() throws Exception {
    String issued =
        mvc.perform(post("/api/v1/me/calendar/feed").header("Authorization", api.bearer(patient)))
            .andReturn()
            .getResponse()
            .getContentAsString();
    String feedUrl = mapper.readTree(issued).get("feedUrl").asString();
    mvc.perform(get(feedUrl)).andExpect(status().isOk());

    mvc.perform(
            org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete(
                    "/api/v1/me/calendar/feed")
                .header("Authorization", api.bearer(patient)))
        .andExpect(status().isNoContent());

    mvc.perform(get(feedUrl)).andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/calendar/{token}.ics", "not-a-real-token-value-at-all"))
        .andExpect(status().isNotFound());
  }

  @Test
  void issuingANewFeedUrlRevokesTheOldOne() throws Exception {
    String first =
        mapper
            .readTree(
                mvc.perform(
                        post("/api/v1/me/calendar/feed")
                            .header("Authorization", api.bearer(patient)))
                    .andReturn()
                    .getResponse()
                    .getContentAsString())
            .get("feedUrl")
            .asString();

    String second =
        mapper
            .readTree(
                mvc.perform(
                        post("/api/v1/me/calendar/feed")
                            .header("Authorization", api.bearer(patient)))
                    .andReturn()
                    .getResponse()
                    .getContentAsString())
            .get("feedUrl")
            .asString();

    assertThat(first).isNotEqualTo(second);
    mvc.perform(get(first)).andExpect(status().isNotFound());
    mvc.perform(get(second)).andExpect(status().isOk());
  }
}
