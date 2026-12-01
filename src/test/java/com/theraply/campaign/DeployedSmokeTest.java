package com.theraply.campaign;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.notNullValue;

import io.qameta.allure.TmsLink;
import io.restassured.response.Response;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** Smoke cases replayed against the deployed stack with REST Assured (tag smoke). */
@Tag("smoke")
@DisplayName("Campagne — smoke sur l'instance déployée")
class DeployedSmokeTest extends DeployedTest {

  @Test
  @TmsLink("TC-API-PAT-001")
  @DisplayName("TC-API-PAT-001 A French-speaking patient registers and reads their account")
  void registration() {
    CampaignClient.Account patient = api.register("TC-API-PAT-001", "PATIENT", "fr");

    api.as(patient)
        .get("/api/v1/me")
        .then()
        .statusCode(200)
        .body("role", equalTo("PATIENT"))
        .body("locale", equalTo("fr"))
        .body("timeZone", equalTo("Europe/Paris"));
  }

  @Test
  @TmsLink("TC-API-PAT-012")
  @DisplayName("TC-API-PAT-012 Discovery lists only verified therapists and validates paging")
  void discovery() {
    CampaignClient.Account patient = api.patient("TC-API-PAT-012");
    CampaignClient.Account therapist = api.verifiedTherapist("TC-API-PAT-012");
    CampaignClient.Account pending = api.register("TC-API-PAT-012", "THERAPIST", "fr");

    // The directory grows with every run of the campaign: walk every page, never just the first.
    List<String> ids = new java.util.ArrayList<>();
    int totalPages = 1;
    for (int page = 0; page < totalPages; page++) {
      io.restassured.path.json.JsonPath body =
          api.as(patient)
              .queryParam("size", 100)
              .queryParam("page", page)
              .get("/api/v1/therapists")
              .then()
              .statusCode(200)
              .extract()
              .jsonPath();
      ids.addAll(body.getList("content.therapistId", String.class));
      totalPages = body.getInt("totalPages");
    }
    assertThat(ids).contains(therapist.userId().toString());
    assertThat(ids).doesNotContain(pending.userId().toString());

    api.as(patient).queryParam("size", 0).get("/api/v1/therapists").then().statusCode(400);
    api.as(patient).queryParam("size", 101).get("/api/v1/therapists").then().statusCode(400);
  }

  @Test
  @TmsLink("TC-API-PAT-016")
  @DisplayName("TC-API-PAT-016 Booking a free slot succeeds, without care relationship it does not")
  void booking() {
    CampaignClient.Account patient = api.onboardedPatient("TC-API-PAT-016", "fr");
    CampaignClient.Account stranger = api.onboardedPatient("TC-API-PAT-016", "fr");
    CampaignClient.Account therapist = api.verifiedTherapist("TC-API-PAT-016");
    api.startCare(patient, therapist.userId(), List.of("INTAKE"));
    Instant slot = api.firstSlot(patient, therapist.userId(), 3);

    api.as(patient)
        .body(
            Map.of(
                "therapistId", therapist.userId(), "startsAt", slot.toString(), "format", "VIDEO"))
        .post("/api/v1/appointments")
        .then()
        .statusCode(201)
        .body("status", equalTo("CONFIRMED"));

    api.as(stranger)
        .body(
            Map.of(
                "therapistId", therapist.userId(),
                "startsAt", slot.plusSeconds(3600).toString(),
                "format", "VIDEO"))
        .post("/api/v1/appointments")
        .then()
        .statusCode(422)
        .body("code", equalTo("no-care-relationship"));
  }

  @Test
  @TmsLink("TC-API-PAT-024")
  @DisplayName("TC-API-PAT-024 A journal entry is encrypted at rest and private to its author")
  void journal() throws Exception {
    CampaignClient.Account author = api.patient("TC-API-PAT-024");
    CampaignClient.Account other = api.patient("TC-API-PAT-024");
    String marker = "marqueur-journal-TC-API-PAT-024-" + UUID.randomUUID();
    UUID entry = api.writeEntry(author, "TC-API-PAT-024", marker);

    api.as(author)
        .get("/api/v1/journal/entries/{id}", entry)
        .then()
        .statusCode(200)
        .body("body", equalTo(marker));
    api.as(other).get("/api/v1/journal/entries/{id}", entry).then().statusCode(404);

    try (Connection db = db();
        PreparedStatement query =
            db.prepareStatement("select body from journal_entry where id = ?")) {
      query.setObject(1, entry);
      try (ResultSet row = query.executeQuery()) {
        assertThat(row.next()).isTrue();
        assertThat(row.getString(1)).isNotBlank().doesNotContain(marker);
      }
    }

    api.as(author).delete("/api/v1/journal/entries/{id}", entry).then().statusCode(204);
    api.as(author).get("/api/v1/journal/entries/{id}", entry).then().statusCode(404);
  }

  @Test
  @TmsLink("TC-API-PAT-034")
  @DisplayName("TC-API-PAT-034 Crisis resources are served without signing in")
  void crisisResources() {
    api.anonymous()
        .queryParam("country", "FR")
        .queryParam("lang", "fr")
        .get("/api/v1/safety/resources")
        .then()
        .statusCode(200)
        .body("size()", org.hamcrest.Matchers.greaterThan(0));
  }

  @Test
  @TmsLink("TC-API-THE-006")
  @DisplayName("TC-API-THE-006 A private note is readable by its author only")
  void privateNotes() {
    CampaignClient.Account patient = api.onboardedPatient("TC-API-THE-006", "fr");
    CampaignClient.Account author = api.verifiedTherapist("TC-API-THE-006");
    CampaignClient.Account otherTherapist = api.verifiedTherapist("TC-API-THE-006");
    api.startCare(patient, author.userId(), List.of("INTAKE"));

    Response created =
        api.as(author)
            .body(Map.of("content", "marqueur-note-TC-API-THE-006"))
            .post("/api/v1/clinical/patients/{id}/notes", patient.userId());
    assertThat(created.statusCode()).as(created.asString()).isEqualTo(201);
    String noteId = created.path("noteId");

    api.as(author)
        .get("/api/v1/clinical/notes/{id}", noteId)
        .then()
        .statusCode(200)
        .body("noteId", notNullValue());
    api.as(patient).get("/api/v1/clinical/notes/{id}", noteId).then().statusCode(403);
    api.as(otherTherapist).get("/api/v1/clinical/notes/{id}", noteId).then().statusCode(404);
    api.asAdmin().get("/api/v1/clinical/notes/{id}", noteId).then().statusCode(403);
  }

  @Test
  @TmsLink("TC-API-NF-004")
  @DisplayName("TC-API-NF-004 Security headers are present and CORS follows the allowlist")
  void headersAndCors() {
    api.anonymous()
        .get("/api/v1/safety/resources")
        .then()
        .header("Content-Security-Policy", notNullValue())
        .header("X-Frame-Options", equalTo("DENY"))
        .header("Referrer-Policy", equalTo("no-referrer"))
        .header("Permissions-Policy", notNullValue());

    api.anonymous()
        .header("Origin", "http://localhost:4200")
        .header("Access-Control-Request-Method", "GET")
        .options("/api/v1/me")
        .then()
        .header("Access-Control-Allow-Origin", equalTo("http://localhost:4200"));
    api.anonymous()
        .header("Origin", "https://evil.example")
        .header("Access-Control-Request-Method", "GET")
        .options("/api/v1/me")
        .then()
        .statusCode(403);
  }
}
