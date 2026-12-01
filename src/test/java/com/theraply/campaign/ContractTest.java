package com.theraply.campaign;

import static org.assertj.core.api.Assertions.assertThat;

import com.atlassian.oai.validator.OpenApiInteractionValidator;
import com.atlassian.oai.validator.report.LevelResolver;
import com.atlassian.oai.validator.report.ValidationReport;
import com.atlassian.oai.validator.restassured.OpenApiValidationFilter;
import io.qameta.allure.Allure;
import io.qameta.allure.TmsLink;
import io.restassured.path.json.JsonPath;
import io.restassured.response.Response;
import io.restassured.specification.RequestSpecification;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * TC-API-NF-005: every GET operation that needs no identifier is called with the first role that
 * may use it, and the successful response is validated against the OpenAPI document the deployed
 * API publishes. Request validation is switched off: the subject is what the API answers.
 */
@DisplayName("Campagne — contrat OpenAPI")
class ContractTest extends DeployedTest {

  @Test
  @TmsLink("TC-API-NF-005")
  @DisplayName("TC-API-NF-005 Successful responses conform to the published OpenAPI contract")
  void responsesConformToTheContract() {
    String specUrl = BASE_URL + "/v3/api-docs";
    OpenApiValidationFilter validation =
        new OpenApiValidationFilter(
            OpenApiInteractionValidator.createForSpecificationUrl(specUrl)
                .withLevelResolver(
                    LevelResolver.create()
                        .withLevel("validation.request", ValidationReport.Level.IGNORE)
                        .build())
                .build());

    Map<String, RequestSpecification> roles = new LinkedHashMap<>();
    roles.put("PATIENT", api.as(api.onboardedPatient("TC-API-NF-005", "fr")));
    roles.put("THERAPIST", api.as(api.verifiedTherapist("TC-API-NF-005")));
    roles.put("ADMIN", api.asAdmin());

    Map<String, Object> paths =
        JsonPath.from(api.anonymous().get("/v3/api-docs").asString()).getMap("paths");
    List<String> validated = new ArrayList<>();
    List<String> violations = new ArrayList<>();
    List<String> noRoleSucceeded = new ArrayList<>();

    for (Map.Entry<String, Object> path : paths.entrySet()) {
      Map<?, ?> operations = (Map<?, ?>) path.getValue();
      if (path.getKey().contains("{")
          || !operations.containsKey("get")
          || path.getKey().contains("/demo/")) {
        continue;
      }
      if (hasRequiredQueryParameter((Map<?, ?>) operations.get("get"))) {
        continue;
      }
      boolean succeeded = false;
      for (Map.Entry<String, RequestSpecification> role : roles.entrySet()) {
        Response probe = role.getValue().get(path.getKey());
        if (probe.statusCode() / 100 != 2) {
          continue;
        }
        succeeded = true;
        try {
          roles.get(role.getKey()).filter(validation).get(path.getKey());
          validated.add("GET " + path.getKey() + " as " + role.getKey());
        } catch (OpenApiValidationFilter.OpenApiValidationException e) {
          violations.add("GET " + path.getKey() + " as " + role.getKey() + ": " + e.getMessage());
        }
        break;
      }
      if (!succeeded) {
        noRoleSucceeded.add("GET " + path.getKey());
      }
    }

    Allure.addAttachment("Validated operations", String.join("\n", validated));
    Allure.addAttachment("Contract violations", String.join("\n\n", violations));
    Allure.addAttachment(
        "Not reachable with a 2xx by any role", String.join("\n", noRoleSucceeded));
    assertThat(validated).as("operations validated").hasSizeGreaterThan(20);
    assertThat(violations).as("responses that differ from the OpenAPI contract").isEmpty();
  }

  private static boolean hasRequiredQueryParameter(Map<?, ?> operation) {
    Object parameters = operation.get("parameters");
    if (!(parameters instanceof List<?> list)) {
      return false;
    }
    return list.stream()
        .map(p -> (Map<?, ?>) p)
        .anyMatch(p -> "query".equals(p.get("in")) && Boolean.TRUE.equals(p.get("required")));
  }
}
