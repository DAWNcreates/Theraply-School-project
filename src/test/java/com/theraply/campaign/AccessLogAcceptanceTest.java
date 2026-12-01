package com.theraply.campaign;

import static org.assertj.core.api.Assertions.assertThat;

import io.qameta.allure.TmsLink;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Regulatory acceptance: what a therapist reads is told back to the patient (N6, N12). */
@DisplayName("Campagne — acceptation réglementaire : journal des accès")
class AccessLogAcceptanceTest extends DeployedTest {

  @Test
  @TmsLink("TC-ACC-NF-004")
  @DisplayName(
      "TC-ACC-NF-004 Every read of a patient's data by their therapist is in the patient's export")
  void therapistReadsAppearInTheExport() {
    // Given a patient in care with the MOOD scope, one check-in and one entry shared
    CampaignClient.Account therapist = api.verifiedTherapist("TC-ACC-NF-004");
    CampaignClient.Account patient = api.onboardedPatient("TC-ACC-NF-004", "fr");
    api.startCare(patient, therapist.userId(), List.of("INTAKE", "MOOD"));
    api.grantConsent(patient, "JOURNAL_SHARING");
    api.as(patient)
        .body(Map.of("mood", 4, "anxiety", 6))
        .post("/api/v1/checkins")
        .then()
        .statusCode(201);
    UUID entryId =
        api.writeEntry(patient, "Partagée", "Entrée partagée avec ma thérapeute (TC-ACC-NF-004).");
    api.as(patient)
        .body(Map.of("therapistId", therapist.userId().toString()))
        .post("/api/v1/journal/entries/{id}/share", entryId)
        .then()
        .statusCode(201);

    // When the therapist reads the mood and the shared entry, then the patient exports
    api.as(therapist)
        .get("/api/v1/patients/{id}/checkins", patient.userId())
        .then()
        .statusCode(200);
    api.as(therapist)
        .get("/api/v1/journal/patients/{id}/shared", patient.userId())
        .then()
        .statusCode(200);
    List<Map<String, Object>> accessLog =
        api.as(patient)
            .get("/api/v1/me/export")
            .then()
            .statusCode(200)
            .extract()
            .path("sections.accessLog");

    // Then both reads are listed: who (role), what (action, resource), when
    assertThat(accessLog)
        .as("the therapist's read of the check-ins, in the accessLog section of the export")
        .isNotNull()
        .anySatisfy(
            row ->
                assertThat(row)
                    .containsEntry("actorRole", "THERAPIST")
                    .containsEntry("action", "WELLBEING_READ")
                    .containsEntry("resourceType", "CHECK_IN")
                    .containsEntry("outcome", "SUCCESS")
                    .extractingByKey("occurredAt")
                    .isNotNull())
        .as("the therapist's read of the shared journal entries")
        .anySatisfy(
            row ->
                assertThat(row)
                    .containsEntry("actorRole", "THERAPIST")
                    .containsEntry("action", "JOURNAL_SHARED_ENTRIES_READ")
                    .containsEntry("resourceType", "JOURNAL_ENTRY")
                    .extractingByKey("occurredAt")
                    .isNotNull());
  }
}
