package com.theraply.ai.infra;

import com.theraply.ai.AiPurpose;
import com.theraply.ai.LlmPort;
import com.theraply.ai.LlmUnavailableException;
import com.theraply.ai.application.AiProperties;
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * A language model served by Ollama's chat API — Ollama Cloud, or a local server (section 6.0).
 *
 * <p>Selected with {@code theraply.integrations.llm=ollama}. Same contract as the Anthropic
 * adapter: the API key comes from the environment, and what is logged is the template, the model,
 * the latency and the token counts — never a prompt and never a completion (N7). One retry on a
 * transient failure, then the breaker.
 *
 * <p>A request that wants JSON asks for Ollama's JSON mode, so the model cannot wrap the object in
 * prose. Reasoning models think before they answer and that counts toward the token cap, which is
 * why only {@code message.content} is read and the thinking trace is discarded unread.
 */
@Component
@ConditionalOnProperty(name = "theraply.integrations.llm", havingValue = "ollama")
class OllamaLlmAdapter implements LlmPort {

  private static final Logger log = LoggerFactory.getLogger(OllamaLlmAdapter.class);

  private final RestClient http;
  private final ObjectMapper mapper;
  private final AiProperties properties;
  private final OllamaProperties ollama;
  private final CircuitBreaker breaker;

  OllamaLlmAdapter(
      RestClient.Builder builder,
      ObjectMapper mapper,
      AiProperties properties,
      OllamaProperties ollama,
      Clock clock) {

    boolean cloud = ollama.baseUrl().contains("ollama.com");
    if (cloud && (ollama.apiKey() == null || ollama.apiKey().isBlank())) {
      throw new IllegalStateException(
          "theraply.ai.ollama.api-key is required when the ollama adapter targets Ollama Cloud");
    }
    SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
    factory.setConnectTimeout((int) properties.timeout().toMillis());
    factory.setReadTimeout((int) properties.timeout().toMillis());

    RestClient.Builder configured = builder.baseUrl(ollama.baseUrl()).requestFactory(factory);
    if (ollama.apiKey() != null && !ollama.apiKey().isBlank()) {
      configured = configured.defaultHeader("Authorization", "Bearer " + ollama.apiKey());
    }
    this.http = configured.build();
    this.mapper = mapper;
    this.properties = properties;
    this.ollama = ollama;
    this.breaker = new CircuitBreaker("llm", 3, Duration.ofMinutes(1), clock);
  }

  @Override
  public String modelId(AiPurpose purpose) {
    return properties.model(purpose);
  }

  @Override
  public LlmResponse complete(LlmRequest request) {
    long startedAt = System.nanoTime();
    try {
      LlmResponse response = breaker.call(() -> attemptWithOneRetry(request));
      log.info(
          "LLM call template={} version={} purpose={} model={} latencyMs={} inputTokens={} "
              + "outputTokens={}",
          request.templateId(),
          request.templateVersion(),
          request.purpose(),
          response.model(),
          (System.nanoTime() - startedAt) / 1_000_000,
          response.inputTokens(),
          response.outputTokens());
      return response;
    } catch (LlmUnavailableException e) {
      log.warn(
          "LLM call failed template={} purpose={} latencyMs={} reason={}",
          request.templateId(),
          request.purpose(),
          (System.nanoTime() - startedAt) / 1_000_000,
          e.getMessage());
      throw e;
    }
  }

  private LlmResponse attemptWithOneRetry(LlmRequest request) {
    try {
      return attempt(request);
    } catch (LlmUnavailableException first) {
      // One retry, for the connection that was reset or the provider that was briefly busy.
      return attempt(request);
    }
  }

  private LlmResponse attempt(LlmRequest request) {
    String model = properties.model(request.purpose());
    List<Map<String, Object>> messages = new ArrayList<>();
    messages.add(Map.of("role", "system", "content", request.systemPrompt()));
    for (Message message : request.messages()) {
      messages.add(
          Map.of(
              "role",
              message.role() == Message.Role.USER ? "user" : "assistant",
              "content",
              message.content()));
    }
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("model", model);
    body.put("messages", messages);
    body.put("stream", false);
    body.put("options", Map.of("num_predict", request.maxOutputTokens()));
    if (request.jsonOnly()) {
      body.put("format", "json");
    }
    if (ollama.think() != null && !ollama.think().isBlank()) {
      body.put("think", ollama.think());
    }

    String raw;
    try {
      raw =
          http.post()
              .uri("/api/chat")
              .contentType(MediaType.APPLICATION_JSON)
              .body(body)
              .retrieve()
              .body(String.class);
    } catch (RuntimeException e) {
      throw new LlmUnavailableException("The model could not be reached", e);
    }

    try {
      JsonNode root = mapper.readTree(raw);
      String text = root.path("message").path("content").asString("").strip();
      if (text.isEmpty()) {
        // Typically the token cap was spent thinking (done_reason "length").
        throw new LlmUnavailableException(
            "The model returned no text (done_reason="
                + root.path("done_reason").asString("unknown")
                + ")");
      }
      return new LlmResponse(
          text,
          root.path("model").asString(model),
          root.path("prompt_eval_count").asInt(0),
          root.path("eval_count").asInt(0));
    } catch (LlmUnavailableException e) {
      throw e;
    } catch (RuntimeException e) {
      throw new LlmUnavailableException("The model's answer could not be read", e);
    }
  }
}
