package com.theraply.ai.infra;

import com.theraply.ai.AiPurpose;
import com.theraply.ai.LlmPort;
import com.theraply.ai.LlmUnavailableException;
import com.theraply.ai.application.AiProperties;
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * The real language model, over Anthropic's Messages API (section 6.0).
 *
 * <p>Selected with {@code theraply.integrations.llm=anthropic}; the API key comes from the
 * environment and never from configuration checked into the repository.
 *
 * <p>What is logged is the template, the model, the latency and the token counts — never a prompt
 * and never a completion (N7). One retry on a transient failure, then the breaker.
 *
 * <p>TODO(review): the request and response shapes follow Anthropic's Messages API as documented.
 * Confirm against the current API documentation before production use, and confirm the configured
 * model ids are current — model names change faster than this file does.
 */
@Component
@ConditionalOnProperty(name = "theraply.integrations.llm", havingValue = "anthropic")
class AnthropicLlmAdapter implements LlmPort {

  private static final Logger log = LoggerFactory.getLogger(AnthropicLlmAdapter.class);
  private static final String API_VERSION = "2023-06-01";

  private final RestClient http;
  private final ObjectMapper mapper;
  private final AiProperties properties;
  private final CircuitBreaker breaker;

  AnthropicLlmAdapter(
      RestClient.Builder builder,
      ObjectMapper mapper,
      AiProperties properties,
      AnthropicProperties anthropic,
      Clock clock) {

    if (anthropic.apiKey() == null || anthropic.apiKey().isBlank()) {
      throw new IllegalStateException(
          "theraply.ai.anthropic.api-key is required when the anthropic adapter is selected");
    }
    SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
    factory.setConnectTimeout((int) properties.timeout().toMillis());
    factory.setReadTimeout((int) properties.timeout().toMillis());

    this.http =
        builder
            .baseUrl(anthropic.baseUrl())
            .requestFactory(factory)
            .defaultHeader("x-api-key", anthropic.apiKey())
            .defaultHeader("anthropic-version", API_VERSION)
            .build();
    this.mapper = mapper;
    this.properties = properties;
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
    for (Message message : request.messages()) {
      messages.add(
          Map.of(
              "role",
              message.role() == Message.Role.USER ? "user" : "assistant",
              "content",
              message.content()));
    }
    Map<String, Object> body =
        Map.of(
            "model",
            model,
            "max_tokens",
            request.maxOutputTokens(),
            "system",
            request.systemPrompt(),
            "messages",
            messages);

    String raw;
    try {
      raw =
          http.post()
              .uri("/v1/messages")
              .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
              .body(body)
              .retrieve()
              .body(String.class);
    } catch (RuntimeException e) {
      throw new LlmUnavailableException("The model could not be reached", e);
    }

    try {
      JsonNode root = mapper.readTree(raw);
      StringBuilder text = new StringBuilder();
      for (JsonNode block : root.path("content")) {
        if ("text".equals(block.path("type").asString(""))) {
          text.append(block.path("text").asString(""));
        }
      }
      if (text.isEmpty()) {
        throw new LlmUnavailableException("The model returned no text");
      }
      return new LlmResponse(
          text.toString(),
          root.path("model").asString(model),
          root.path("usage").path("input_tokens").asInt(0),
          root.path("usage").path("output_tokens").asInt(0));
    } catch (LlmUnavailableException e) {
      throw e;
    } catch (RuntimeException e) {
      throw new LlmUnavailableException("The model's answer could not be read", e);
    }
  }
}
