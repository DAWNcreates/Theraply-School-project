package com.theraply.campaign;

import static org.junit.jupiter.api.Assumptions.assumeTrue;

import io.restassured.RestAssured;
import io.restassured.builder.RequestSpecBuilder;
import io.restassured.filter.log.LogDetail;
import io.restassured.http.ContentType;
import io.restassured.specification.RequestSpecification;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.time.Duration;
import java.util.Optional;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Tag;

/**
 * Base of the campaign tests that run against a deployed Theraply (TEST_STRATEGY.md §5.2), not an
 * in-memory context: the API over HTTP with REST Assured, and the deployed database over JDBC where
 * a case must prove what is (not) stored.
 *
 * <p>Tagged {@code deployed}: the default build skips them; {@code ./mvnw -Pcampaign test} runs
 * only them. Targets, by system property: {@code theraply.baseUrl} (default the test stack,
 * http://localhost:18080) and {@code theraply.dbUrl}.
 */
@Tag("deployed")
abstract class DeployedTest {

  static final String BASE_URL = System.getProperty("theraply.baseUrl", "http://localhost:18080");
  static final String DB_URL =
      System.getProperty("theraply.dbUrl", "jdbc:postgresql://127.0.0.1:15433/theraply");

  private static Boolean modelAvailable;

  static RequestSpecification spec;
  static CampaignClient api;

  @BeforeAll
  static void connect() {
    RestAssured.enableLoggingOfRequestAndResponseIfValidationFails(LogDetail.ALL);
    spec = new RequestSpecBuilder().setBaseUri(BASE_URL).setContentType(ContentType.JSON).build();
    api = new CampaignClient(spec);
    api.seedDemo();
  }

  static Connection db() throws SQLException {
    return DriverManager.getConnection(
        DB_URL,
        System.getProperty("theraply.dbUser", "theraply"),
        System.getProperty("theraply.dbPassword", "theraply"));
  }

  /**
   * Cases that need the real language model run only when Ollama Cloud accepts the key in .env.
   * Otherwise they are aborted, not failed: the environment is missing, and Kiwi records them as
   * BLOCKED with this reason.
   */
  static void requireLanguageModel() {
    assumeTrue(
        languageModelAvailable(),
        "BLOCKED: Ollama Cloud refuses the configured key (HTTP 401); the language model is"
            + " unavailable, so this case cannot be executed");
  }

  static synchronized boolean languageModelAvailable() {
    if (modelAvailable == null) {
      // tests/infra/fault.sh llm-down breaks the deployed API's key, not the one in .env.
      modelAvailable = !Boolean.getBoolean("theraply.llmDown") && probeOllamaCloud();
    }
    return modelAvailable;
  }

  private static boolean probeOllamaCloud() {
    Optional<String> key = envValue("THERAPLY_OLLAMA_API_KEY");
    if (key.isEmpty()) {
      return false;
    }
    try {
      HttpRequest request =
          HttpRequest.newBuilder(URI.create("https://ollama.com/api/chat"))
              .timeout(Duration.ofSeconds(60))
              .header("Authorization", "Bearer " + key.get())
              .header("Content-Type", "application/json")
              .POST(
                  HttpRequest.BodyPublishers.ofString(
                      "{\"model\":\"gpt-oss:120b\",\"stream\":false,\"options\":{\"num_predict\":1},"
                          + "\"messages\":[{\"role\":\"user\",\"content\":\"ok\"}]}"))
              .build();
      return HttpClient.newHttpClient()
              .send(request, HttpResponse.BodyHandlers.discarding())
              .statusCode()
          == 200;
    } catch (Exception e) {
      return false;
    }
  }

  /** A value from the repository's .env (never committed), or from the environment. */
  static Optional<String> envValue(String name) {
    String fromEnv = System.getenv(name);
    if (fromEnv != null && !fromEnv.isBlank()) {
      return Optional.of(fromEnv);
    }
    Path env = Path.of(".env");
    if (!Files.exists(env)) {
      return Optional.empty();
    }
    try {
      return Files.readAllLines(env, StandardCharsets.UTF_8).stream()
          .filter(line -> line.startsWith(name + "="))
          .map(line -> line.substring(name.length() + 1).strip())
          .filter(value -> !value.isEmpty())
          .findFirst();
    } catch (java.io.IOException e) {
      return Optional.empty();
    }
  }
}
