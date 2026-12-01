package com.theraply.campaign;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import io.qameta.allure.TmsLink;
import io.restassured.response.Response;
import java.io.File;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Real fault injection (no mock): the deployed API is restarted with an unreachable embeddings
 * service, as {@code tests/infra/fault.sh embeddings-down} does, then restored.
 *
 * <p>Restarting the API disturbs every other case, so this runs only on request ({@code
 * -Dtheraply.faultInjection=true}) against the local test stack.
 */
@Tag("fault")
@DisplayName("Campagne — injection de panne réelle")
class EmbeddingsFaultTest extends DeployedTest {

  private static final String GOALS = "dormir mieux et gérer le stress au travail";

  @Test
  @TmsLink("TC-API-IA-003")
  @DisplayName("TC-API-IA-003 Matching still answers when the embeddings service is down")
  void matchingSurvivesEmbeddingsOutage() throws Exception {
    assumeTrue(
        Boolean.getBoolean("theraply.faultInjection"),
        "BLOCKED: restarts the API; run with -Dtheraply.faultInjection=true");
    CampaignClient.Account patient = api.onboardedAiPatient("TC-API-IA-003", "fr");
    api.step(
        patient, "CONCERNS", Map.of("concerns", List.of("SLEEP", "STRESS"), "goalNotes", GOALS));
    api.verifiedTherapist("TC-API-IA-003");

    // Control: with embeddings up, the semantic factor is part of the score
    assertThat(semanticScores(run(patient))).as("semantic factor, embeddings up").isNotEmpty();

    try {
      restartApi("http://host.docker.internal:9/v1/embeddings");
      Response response = run(patient);
      assertThat(response.statusCode()).as(response.asString()).isIn(200, 201);
      assertThat(response.jsonPath().getList("recommendations")).isNotEmpty();
      assertThat(semanticScores(response))
          .as("semantic factor while embeddings are down: absent or zero")
          .allSatisfy(score -> assertThat(score).isZero());
    } finally {
      restartApi(null);
    }
    // Postcondition: embeddings back, the factor returns
    assertThat(semanticScores(run(patient))).as("semantic factor, restored").isNotEmpty();
  }

  private static Response run(CampaignClient.Account patient) {
    // Tokens are signed by a key generated at start-up: sign in again after each restart
    CampaignClient.Account fresh = api.login(patient.email(), CampaignClient.PASSWORD);
    return api.as(fresh).body(Map.of()).post("/api/v1/matching/runs");
  }

  private static List<Double> semanticScores(Response response) {
    assertThat(response.statusCode()).as(response.asString()).isIn(200, 201);
    List<Map<String, Object>> recommendations = response.jsonPath().getList("recommendations");
    return recommendations.stream()
        .map(r -> (Map<?, ?>) ((Map<?, ?>) r.get("factors")).get("SEMANTIC"))
        .filter(Objects::nonNull)
        .map(f -> ((Number) f.get("score")).doubleValue())
        .toList();
  }

  /** Recreates the API container; a null {@code embeddingsUrl} restores the configured one. */
  private static void restartApi(String embeddingsUrl) throws IOException, InterruptedException {
    ProcessBuilder builder =
        new ProcessBuilder(
                "docker",
                "compose",
                "-f",
                "tests/infra/docker-compose.test.yml",
                "--env-file",
                ".env",
                "--profile",
                "app",
                "up",
                "-d",
                "app")
            .directory(new File(System.getProperty("user.dir")))
            .inheritIO();
    if (embeddingsUrl != null) {
      builder.environment().put("THERAPLY_EMBEDDINGS_URL", embeddingsUrl);
    }
    // "up -d" returns once the old container is replaced: readiness now answers for the new one.
    assertThat(builder.start().waitFor()).as("docker compose up").isZero();
    HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    CampaignClient.eventually(
        "the restarted API to be ready", Duration.ofMinutes(5), () -> ready(http) ? true : null);
  }

  private static boolean ready(HttpClient http) {
    try {
      return http.send(
              HttpRequest.newBuilder(URI.create(BASE_URL + "/actuator/health/readiness"))
                  .timeout(Duration.ofSeconds(5))
                  .build(),
              HttpResponse.BodyHandlers.ofString())
          .body()
          .contains("\"UP\"");
    } catch (IOException _) {
      return false; // still starting
    } catch (InterruptedException _) {
      Thread.currentThread().interrupt();
      return false;
    }
  }
}
