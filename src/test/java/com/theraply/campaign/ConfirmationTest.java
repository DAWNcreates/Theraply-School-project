package com.theraply.campaign;

import io.qameta.allure.TmsLink;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** Confirmation tests of corrected anomalies, against the deployed stack (strategy §6). */
@Tag("confirmation")
@DisplayName("Campagne — tests de confirmation")
class ConfirmationTest extends DeployedTest {

  @Test
  @TmsLink("TC-API-PAT-033")
  @DisplayName("TC-API-PAT-033 After erasure the old access token stops working at once (ANO-01)")
  void erasedAccountTokenIsRefused() {
    CampaignClient.Account patient = api.patient("TC-API-PAT-033");
    api.writeEntry(patient, "Avant", "Avant l'effacement (TC-API-PAT-033).");
    api.as(patient).get("/api/v1/me/export").then().statusCode(200);

    api.as(patient)
        .body(Map.of("confirmation", "ERASE MY ACCOUNT"))
        .delete("/api/v1/me/account")
        .then()
        .statusCode(200);

    api.as(patient).get("/api/v1/me").then().statusCode(401);
    api.as(patient)
        .body(Map.of("body", "après effacement"))
        .post("/api/v1/journal/entries")
        .then()
        .statusCode(401);
  }
}
