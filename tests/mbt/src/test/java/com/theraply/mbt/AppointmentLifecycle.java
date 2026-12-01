package com.theraply.mbt;

import static io.restassured.RestAssured.given;
import static org.assertj.core.api.Assertions.assertThat;

import io.restassured.http.ContentType;
import io.restassured.path.json.JsonPath;
import io.restassured.response.Response;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.graphwalker.core.machine.ExecutionContext;

/**
 * Executes the appointment model against the deployed API. Each edge performs the action through
 * REST; each vertex checks that the API reports the state the model is in, and a final state also
 * checks that nothing can leave it (no confirm, cancel, reschedule or outcome is accepted).
 *
 * <p>After every step the invariant "a therapist never has two active appointments at the same
 * time" is checked over everything this execution booked. Time-dependent guards (outcome only
 * after the start) are reached by moving the demo clock, which every restart puts back.
 */
public abstract class AppointmentLifecycle extends ExecutionContext implements AppointmentModel {

  static final String API = System.getProperty("theraply.apiUrl", "http://localhost:8080") + "/api/v1";
  static final String PASSWORD = "correct-horse-battery-staple";

  record Account(UUID id, String token) {}

  private Account admin;
  private Account manualTherapist;
  private Account autoTherapist;
  private Account patient;
  private Account currentTherapist;
  private String appointmentId;
  private Instant startsAt;
  private final List<String> stepLog = new ArrayList<>();

  List<String> steps() {
    return stepLog;
  }

  // --- edges ------------------------------------------------------------------------------------

  @Override
  public void e_Init() {
    resetClock();
    admin = login("admin@example.test", "demo-admin-password-2026");
    manualTherapist = therapist(false);
    autoTherapist = therapist(true);
    log("init: two therapists (manual and automatic confirmation)");
  }

  @Override
  public void e_BookManual() {
    book(manualTherapist);
  }

  @Override
  public void e_BookAuto() {
    book(autoTherapist);
  }

  @Override
  public void e_Confirm() {
    expect(call(currentTherapist, "POST", "/appointments/" + appointmentId + "/confirm", null), 200);
  }

  @Override
  public void e_CancelRequested() {
    cancelByPatient();
  }

  @Override
  public void e_CancelConfirmed() {
    cancelByPatient();
  }

  @Override
  public void e_RescheduleRequested() {
    reschedule();
  }

  @Override
  public void e_RescheduleConfirmed() {
    reschedule();
  }

  @Override
  public void e_Complete() {
    outcome("COMPLETED");
  }

  @Override
  public void e_MarkNoShow() {
    outcome("NO_SHOW");
  }

  @Override
  public void e_Restart() {
    resetClock();
    appointmentId = null;
    log("restart");
  }

  // --- vertices ---------------------------------------------------------------------------------

  @Override
  public void v_NoAppointment() {
    checkInvariant();
  }

  @Override
  public void v_Requested() {
    assertStatus("REQUESTED");
    checkInvariant();
  }

  @Override
  public void v_Confirmed() {
    assertStatus("CONFIRMED");
    checkInvariant();
  }

  @Override
  public void v_Cancelled() {
    assertFinal("CANCELLED");
  }

  @Override
  public void v_Rescheduled() {
    assertFinal("RESCHEDULED");
  }

  @Override
  public void v_Completed() {
    assertFinal("COMPLETED");
  }

  @Override
  public void v_NoShow() {
    assertFinal("NO_SHOW");
  }

  // --- actions ----------------------------------------------------------------------------------

  private void book(Account therapist) {
    patient = patientInCareWith(therapist);
    currentTherapist = therapist;
    startsAt = freeSlot(therapist, 3);
    Response booked =
        call(
            patient,
            "POST",
            "/appointments",
            Map.of("therapistId", therapist.id().toString(), "startsAt", startsAt.toString(), "format", "VIDEO"));
    expect(booked, 201);
    appointmentId = booked.path("appointmentId");
    log("book " + booked.path("status") + " " + appointmentId + " at " + startsAt);
  }

  private void cancelByPatient() {
    expect(call(patient, "POST", "/appointments/" + appointmentId + "/cancel", Map.of("reason", "MBT")), 200);
    log("cancel " + appointmentId);
  }

  private void reschedule() {
    Instant newStart = freeSlot(currentTherapist, 5);
    Response moved =
        call(patient, "POST", "/appointments/" + appointmentId + "/reschedule", Map.of("startsAt", newStart.toString()));
    expect(moved, 200, 201);
    log("reschedule " + appointmentId + " → " + moved.path("appointmentId"));
  }

  private void outcome(String outcome) {
    // Guard: an outcome exists only once the session has started — move the demo clock past it.
    Duration untilAfterStart = Duration.between(serverNow(), startsAt).plusMinutes(5);
    if (!untilAfterStart.isNegative()) {
      expect(call(null, "POST", "/demo/clock", Map.of("advanceBy", untilAfterStart.toString())), 200);
    }
    expect(call(currentTherapist, "POST", "/appointments/" + appointmentId + "/outcome", Map.of("outcome", outcome)), 200);
    log("outcome " + outcome + " " + appointmentId);
  }

  // --- checks -----------------------------------------------------------------------------------

  private void assertStatus(String expected) {
    Response appointment = call(patient, "GET", "/appointments/" + appointmentId, null);
    expect(appointment, 200);
    assertThat(appointment.<String>path("status")).as("status of %s", appointmentId).isEqualTo(expected);
  }

  /** A final state: the status matches and every action that would leave it is refused. */
  private void assertFinal(String expected) {
    assertStatus(expected);
    String base = "/appointments/" + appointmentId;
    for (Response attempt :
        List.of(
            call(currentTherapist, "POST", base + "/confirm", null),
            call(patient, "POST", base + "/cancel", Map.of("reason", "MBT")),
            call(patient, "POST", base + "/reschedule", Map.of("startsAt", freeSlot(currentTherapist, 6).toString())),
            call(currentTherapist, "POST", base + "/outcome", Map.of("outcome", "COMPLETED")))) {
      assertThat(attempt.statusCode()).as("leaving the final state %s must be refused", expected).isBetween(400, 499);
    }
    assertStatus(expected);
    checkInvariant();
  }

  /** No therapist of this execution has two active appointments at overlapping times. */
  private void checkInvariant() {
    for (Account therapist : List.of(manualTherapist, autoTherapist)) {
      // GET /appointments returns a plain JSON array (no paging).
      List<Map<String, Object>> items = call(therapist, "GET", "/appointments", null).jsonPath().getList("$");
      List<Map<String, Object>> active =
          items.stream().filter(a -> List.of("REQUESTED", "CONFIRMED").contains(a.get("status"))).toList();
      for (int i = 0; i < active.size(); i++) {
        for (int j = i + 1; j < active.size(); j++) {
          Instant aStart = Instant.parse((String) active.get(i).get("startsAt"));
          Instant aEnd = Instant.parse((String) active.get(i).get("endsAt"));
          Instant bStart = Instant.parse((String) active.get(j).get("startsAt"));
          Instant bEnd = Instant.parse((String) active.get(j).get("endsAt"));
          assertThat(aStart.isBefore(bEnd) && bStart.isBefore(aEnd)).as("double booking").isFalse();
        }
      }
    }
  }

  // --- fixtures ---------------------------------------------------------------------------------

  private Account therapist(boolean autoConfirm) {
    Account t = register("THERAPIST");
    expect(call(t, "PUT", "/therapists/me/profile", Map.of(
        "displayName", "Dr MBT", "bio", "Model-based testing", "yearsExperience", 5, "gender", "FEMALE",
        "specializations", List.of("ANXIETY"), "approaches", List.of("CBT"), "languages", List.of("fr"),
        "clientPopulations", List.of("Adults"))), 200);
    expect(call(t, "PUT", "/therapists/me/credentials", Map.of(
        "licenseNumber", "MBT-" + UUID.randomUUID().toString().substring(0, 8), "licenseAuthority", "Example Board",
        "licenseExpiresAt", "2032-01-01", "credentials", List.of())), 200);
    expect(call(t, "PUT", "/therapists/me/session-types", Map.of("sessionTypes", List.of(Map.of(
        "format", "VIDEO", "durationMinutes", 60, "priceMinor", 6000, "currency", "EUR")))), 200);
    String caseId = null;
    for (int i = 0; i < 60 && caseId == null; i++) {
      List<Map<String, Object>> cases = call(admin, "GET",
          "/admin/therapists/verification?status=PENDING&size=100&therapistId=" + t.id(), null).jsonPath().getList("content");
      caseId = cases.stream().filter(c -> t.id().toString().equals(c.get("therapistId")) && c.get("licenseExpiresAt") != null)
          .map(c -> (String) c.get("id")).findFirst().orElse(null);
      if (caseId == null) {
        sleep(500);
      }
    }
    expect(call(admin, "POST", "/admin/therapists/verification/" + caseId + "/start-review", null), 200);
    expect(call(admin, "POST", "/admin/therapists/verification/" + caseId + "/approve", Map.of("notes", "MBT")), 200);
    List<Map<String, Object>> rules = new ArrayList<>();
    for (java.time.DayOfWeek day : java.time.DayOfWeek.values()) {
      rules.add(Map.of("dayOfWeek", day.name(), "startLocalTime", "08:00", "endLocalTime", "20:00",
          "slotMinutes", 60, "bufferMinutes", 0, "formats", List.of("VIDEO")));
    }
    expect(call(t, "PUT", "/therapists/me/availability", Map.of("rules", rules)), 200);
    expect(call(t, "PUT", "/therapists/me/booking-policy", Map.of("autoConfirm", autoConfirm)), 200);
    return t;
  }

  private Account patientInCareWith(Account therapist) {
    Account p = register("PATIENT");
    for (Object[] step : new Object[][] {
        {"ABOUT_YOU", Map.of("ageRange", "AGE_25_34")}, {"CONCERNS", Map.of("concerns", List.of("ANXIETY"))},
        {"GOALS", Map.of("goals", List.of("MANAGE_ANXIETY"))},
        {"THERAPIST_PREFERENCES", Map.of("languages", List.of("fr"), "languageStrength", "PREFER", "approaches", List.of("CBT"))},
        {"SESSION_PREFERENCES", Map.of("formats", List.of("VIDEO"))}}) {
      expect(call(p, "PATCH", "/patients/me/onboarding/" + step[0], step[1]), 200);
    }
    expect(call(p, "POST", "/patients/me/onboarding/complete", null), 200);
    expect(call(p, "POST", "/me/consents", Map.of("type", "THERAPIST_DATA_ACCESS")), 200);
    expect(call(p, "POST", "/care/relationships", Map.of("therapistId", therapist.id().toString(), "scopes", List.of("INTAKE"))), 201);
    return p;
  }

  private Instant freeSlot(Account therapist, int daysAhead) {
    LocalDate from = LocalDate.ofInstant(serverNow(), ZoneOffset.UTC).plusDays(daysAhead);
    List<String> starts = call(therapist, "GET", "/therapists/" + therapist.id() + "/slots?format=VIDEO&from=" + from
        + "&to=" + from.plusDays(6), null).jsonPath().getList("startsAt");
    assertThat(starts).as("free slots").isNotEmpty();
    return Instant.parse(starts.get(new java.util.Random().nextInt(Math.min(20, starts.size()))));
  }

  private Instant serverNow() {
    return Instant.parse(call(null, "GET", "/demo/clock", null).path("now"));
  }

  private void resetClock() {
    call(null, "DELETE", "/demo/clock", null);
  }

  private Account register(String role) {
    String email = "mbt-" + role.toLowerCase() + "-" + UUID.randomUUID().toString().substring(0, 8) + "@example.test";
    Response r = call(null, "POST", "/auth/register", Map.of("email", email, "password", PASSWORD, "role", role,
        "locale", "fr", "timeZone", "Europe/Paris", "country", "FR", "dateOfBirth", "1995-05-05",
        "acceptedConsents", List.of("TERMS", "PRIVACY")));
    expect(r, 201);
    return account(r.path("accessToken"));
  }

  private Account login(String email, String password) {
    Response r = call(null, "POST", "/auth/login", Map.of("email", email, "password", password));
    expect(r, 200);
    return account(r.path("accessToken"));
  }

  private static Account account(String token) {
    String payload = new String(Base64.getUrlDecoder().decode(token.split("\\.")[1]));
    return new Account(UUID.fromString(JsonPath.from(payload).getString("sub")), token);
  }

  private static Response call(Account who, String method, String path, Object body) {
    var request = given().baseUri(API).contentType(ContentType.JSON);
    if (who != null) {
      request = request.header("Authorization", "Bearer " + who.token());
    }
    if (body != null) {
      request = request.body(body);
    }
    return request.request(method, path);
  }

  private static void expect(Response response, int... statuses) {
    assertThat(response.statusCode()).as(response.asString()).isIn(java.util.Arrays.stream(statuses).boxed().toList());
  }

  private void log(String step) {
    stepLog.add(step);
  }

  private static void sleep(long millis) {
    try {
      Thread.sleep(millis);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    }
  }
}
