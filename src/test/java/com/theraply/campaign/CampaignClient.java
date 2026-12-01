package com.theraply.campaign;

import static io.restassured.RestAssured.given;
import static org.assertj.core.api.Assertions.assertThat;

import io.restassured.path.json.JsonPath;
import io.restassured.response.Response;
import io.restassured.specification.RequestSpecification;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;

/**
 * The API flows the campaign needs, over HTTP against a deployed instance. Every account it creates
 * has a unique synthetic address carrying the case id, so data from different cases never mix even
 * though the deployed database is shared.
 */
final class CampaignClient {

  static final String PASSWORD = "correct-horse-battery-staple";
  static final String ADMIN_EMAIL = "admin@example.test";
  static final String ADMIN_PASSWORD = "demo-admin-password-2026";

  /** A signed-in user. */
  record Account(UUID userId, String email, String accessToken, String refreshToken) {
    String bearer() {
      return "Bearer " + accessToken;
    }
  }

  private final RequestSpecification spec;
  private String adminBearer;

  CampaignClient(RequestSpecification spec) {
    this.spec = spec;
  }

  RequestSpecification as(Account account) {
    return given().spec(spec).header("Authorization", account.bearer());
  }

  RequestSpecification anonymous() {
    return given().spec(spec);
  }

  RequestSpecification asAdmin() {
    if (adminBearer == null) {
      adminBearer =
          "Bearer "
              + anonymous()
                  .body(Map.of("email", ADMIN_EMAIL, "password", ADMIN_PASSWORD))
                  .post("/api/v1/auth/login")
                  .then()
                  .statusCode(200)
                  .extract()
                  .path("accessToken");
    }
    return given().spec(spec).header("Authorization", adminBearer);
  }

  /**
   * Seeds the demo data if it is not there yet. The campaign does not depend on it — every case
   * builds its own accounts — so a failure here is reported by its own case (ANO-04), not here.
   */
  int seedDemo() {
    return anonymous().post("/api/v1/demo/seed").statusCode();
  }

  // --- accounts -------------------------------------------------------------------------------

  Account register(String caseId, String role, String locale) {
    String email =
        caseId.toLowerCase() + "-" + UUID.randomUUID().toString().substring(0, 8) + "@example.test";
    Response response =
        anonymous()
            .body(
                Map.of(
                    "email",
                    email,
                    "password",
                    PASSWORD,
                    "role",
                    role,
                    "locale",
                    locale,
                    "timeZone",
                    "Europe/Paris",
                    "country",
                    "FR",
                    "dateOfBirth",
                    "1995-05-05",
                    "acceptedConsents",
                    List.of("TERMS", "PRIVACY")))
            .post("/api/v1/auth/register");
    assertThat(response.statusCode()).as(response.asString()).isEqualTo(201);
    String access = response.path("accessToken");
    return new Account(subjectOf(access), email, access, response.path("refreshToken"));
  }

  Account patient(String caseId) {
    return register(caseId, "PATIENT", "en");
  }

  Account login(String email, String password) {
    Response response =
        anonymous().body(Map.of("email", email, "password", password)).post("/api/v1/auth/login");
    assertThat(response.statusCode()).as(response.asString()).isEqualTo(200);
    String access = response.path("accessToken");
    return new Account(subjectOf(access), email, access, response.path("refreshToken"));
  }

  void grantConsent(Account who, String type) {
    as(who).body(Map.of("type", type)).post("/api/v1/me/consents").then().statusCode(200);
  }

  /** A patient with a complete profile and therapist data access granted. */
  Account onboardedPatient(String caseId, String locale) {
    Account patient = register(caseId, "PATIENT", locale);
    step(patient, "ABOUT_YOU", Map.of("ageRange", "AGE_25_34"));
    step(patient, "CONCERNS", Map.of("concerns", List.of("ANXIETY", "SLEEP")));
    step(patient, "GOALS", Map.of("goals", List.of("MANAGE_ANXIETY", "IMPROVE_SLEEP")));
    step(
        patient,
        "THERAPIST_PREFERENCES",
        Map.of(
            "languages",
            List.of("fr"),
            "languageStrength",
            "PREFER",
            "approaches",
            List.of("CBT")));
    step(patient, "SESSION_PREFERENCES", Map.of("formats", List.of("VIDEO")));
    as(patient).post("/api/v1/patients/me/onboarding/complete").then().statusCode(200);
    grantConsent(patient, "THERAPIST_DATA_ACCESS");
    return patient;
  }

  void step(Account patient, String step, Map<String, ?> body) {
    as(patient)
        .body(body)
        .patch("/api/v1/patients/me/onboarding/{step}", step)
        .then()
        .statusCode(200);
  }

  /** A patient who agreed to AI processing and switched both AI features on. */
  Account aiPatient(String caseId, String locale) {
    return enableAi(register(caseId, "PATIENT", locale));
  }

  /** An onboarded patient, able to start care, with both AI features on. */
  Account onboardedAiPatient(String caseId, String locale) {
    return enableAi(onboardedPatient(caseId, locale));
  }

  private Account enableAi(Account patient) {
    grantConsent(patient, "AI_PROCESSING");
    as(patient)
        .body(Map.of("smartJournal", true, "personalRag", true))
        .put("/api/v1/ai/settings")
        .then()
        .statusCode(200);
    return patient;
  }

  /**
   * A therapist of the case's own: profile, licence, one video session type, approved by the
   * administrator, available every day 08:00–20:00 (Europe/Paris) in one-hour slots. Independent of
   * the demo seed, so a case never competes with another for the same therapist.
   */
  Account verifiedTherapist(String caseId) {
    Account therapist = register(caseId, "THERAPIST", "fr");
    as(therapist)
        .body(
            Map.of(
                "displayName",
                "Dr " + caseId,
                "bio",
                "Thérapeute de test " + caseId,
                "yearsExperience",
                5,
                "gender",
                "FEMALE",
                "specializations",
                List.of("ANXIETY", "SLEEP"),
                "approaches",
                List.of("CBT"),
                "languages",
                List.of("fr", "en"),
                "clientPopulations",
                List.of("Adults")))
        .put("/api/v1/therapists/me/profile")
        .then()
        .statusCode(200);
    as(therapist)
        .body(
            Map.of(
                "licenseNumber",
                "SYNTH-" + UUID.randomUUID().toString().substring(0, 8),
                "licenseAuthority",
                "Example Board",
                "licenseExpiresAt",
                "2032-01-01",
                "credentials",
                List.of()))
        .put("/api/v1/therapists/me/credentials")
        .then()
        .statusCode(200);
    as(therapist)
        .body(
            Map.of(
                "sessionTypes",
                List.of(
                    Map.of(
                        "format",
                        "VIDEO",
                        "durationMinutes",
                        60,
                        "priceMinor",
                        6000,
                        "currency",
                        "EUR"))))
        .put("/api/v1/therapists/me/session-types")
        .then()
        .statusCode(200);
    approve(therapist.userId());
    List<Map<String, Object>> rules =
        java.util.Arrays.stream(java.time.DayOfWeek.values())
            .map(
                day ->
                    Map.<String, Object>of(
                        "dayOfWeek",
                        day.name(),
                        "startLocalTime",
                        "08:00",
                        "endLocalTime",
                        "20:00",
                        "slotMinutes",
                        60,
                        "bufferMinutes",
                        0,
                        "formats",
                        List.of("VIDEO")))
            .toList();
    as(therapist)
        .body(Map.of("rules", rules))
        .put("/api/v1/therapists/me/availability")
        .then()
        .statusCode(200);
    return therapist;
  }

  private void approve(UUID therapistId) {
    String caseId =
        eventually(
            "a reviewable verification case",
            () -> {
              List<Map<String, Object>> cases =
                  asAdmin()
                      .queryParam("status", "PENDING")
                      .queryParam("therapistId", therapistId.toString())
                      .queryParam("size", 100)
                      .get("/api/v1/admin/therapists/verification")
                      .then()
                      .statusCode(200)
                      .extract()
                      .path("content");
              return cases.stream()
                  .filter(c -> therapistId.toString().equals(c.get("therapistId")))
                  .filter(c -> c.get("licenseExpiresAt") != null)
                  .map(c -> (String) c.get("id"))
                  .findFirst()
                  .orElse(null);
            });
    asAdmin()
        .post("/api/v1/admin/therapists/verification/{id}/start-review", caseId)
        .then()
        .statusCode(200);
    asAdmin()
        .body(Map.of("notes", "Vérifié par la campagne de test."))
        .post("/api/v1/admin/therapists/verification/{id}/approve", caseId)
        .then()
        .statusCode(200);
  }

  /** The first free video slot at least {@code daysAhead} days from today. */
  java.time.Instant firstSlot(Account who, UUID therapistId, int daysAhead) {
    java.time.LocalDate from = java.time.LocalDate.now().plusDays(daysAhead);
    List<String> starts =
        as(who)
            .queryParam("from", from.toString())
            .queryParam("to", from.plusDays(6).toString())
            .queryParam("format", "VIDEO")
            .get("/api/v1/therapists/{id}/slots", therapistId)
            .then()
            .statusCode(200)
            .extract()
            .path("startsAt");
    assertThat(starts).as("free slots").isNotEmpty();
    return java.time.Instant.parse(starts.getFirst());
  }

  UUID startCare(Account patient, UUID therapistId, List<String> scopes) {
    Response response =
        as(patient)
            .body(Map.of("therapistId", therapistId.toString(), "scopes", scopes))
            .post("/api/v1/care/relationships");
    assertThat(response.statusCode()).as(response.asString()).isEqualTo(201);
    return UUID.fromString(response.path("relationshipId"));
  }

  UUID conversationOf(Account who) {
    return eventually(
        "a conversation for the care relationship",
        () -> {
          List<String> ids =
              as(who).get("/api/v1/conversations").then().extract().path("conversationId");
          return ids == null || ids.isEmpty() ? null : UUID.fromString(ids.getFirst());
        });
  }

  Response send(Account who, UUID conversationId, String body) {
    return as(who)
        .body(Map.of("messageId", UUID.randomUUID().toString(), "type", "TEXT", "body", body))
        .post("/api/v1/conversations/{id}/messages", conversationId);
  }

  // --- wellbeing and AI -----------------------------------------------------------------------

  UUID writeEntry(Account patient, String title, String body) {
    Response response =
        as(patient)
            .body(Map.of("title", title, "body", body, "mood", 6))
            .post("/api/v1/journal/entries");
    assertThat(response.statusCode()).as(response.asString()).isEqualTo(201);
    return UUID.fromString(response.path("entryId"));
  }

  Response ask(Account patient, String question, String language) {
    Map<String, String> body =
        language == null
            ? Map.of("question", question)
            : Map.of("question", question, "language", language);
    return as(patient).body(body).post("/api/v1/ai/ask");
  }

  // --- helpers --------------------------------------------------------------------------------

  /** Polls until the supplier returns a value: module events are handled after commit. */
  static <T> T eventually(String what, Supplier<T> probe) {
    return eventually(what, Duration.ofSeconds(60), probe);
  }

  /** Polls until the supplier returns a value, for at most {@code timeout}. */
  static <T> T eventually(String what, Duration timeout, Supplier<T> probe) {
    Instant deadline = Instant.now().plus(timeout);
    while (Instant.now().isBefore(deadline)) {
      T value = probe.get();
      if (value != null) {
        return value;
      }
      sleep(Duration.ofMillis(500));
    }
    throw new AssertionError("Timed out waiting for " + what);
  }

  static void sleep(Duration duration) {
    try {
      Thread.sleep(duration);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    }
  }

  private static UUID subjectOf(String jwt) {
    String payload = new String(Base64.getUrlDecoder().decode(jwt.split("\\.")[1]));
    return UUID.fromString(JsonPath.from(payload).getString("sub"));
  }
}
