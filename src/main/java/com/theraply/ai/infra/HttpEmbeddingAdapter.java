package com.theraply.ai.infra;

import com.theraply.ai.EmbeddingPort;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * A real embedding model, over the request shape most providers expose: {@code POST} a model name
 * and a list of inputs, get back {@code data[].embedding} (section 6.0).
 *
 * <p>The endpoint is configuration rather than a provider baked into the code, because which
 * provider retrieves best across English and French is a decision to make with measurements, not in
 * advance. Selected with {@code theraply.integrations.embeddings=http}.
 *
 * <p>TODO(review): confirm the request and response shapes against the chosen provider's
 * documentation before production use, and record the decision in an ADR — the dimension and model
 * id are stored on every vector and changing them means re-indexing everyone.
 */
@Component
@ConditionalOnProperty(name = "theraply.integrations.embeddings", havingValue = "http")
class HttpEmbeddingAdapter implements EmbeddingPort {

  private final RestClient http;
  private final ObjectMapper mapper;
  private final EmbeddingProperties properties;

  HttpEmbeddingAdapter(
      RestClient.Builder builder, ObjectMapper mapper, EmbeddingProperties properties) {
    if (properties.url() == null || properties.model() == null || properties.dimension() <= 0) {
      throw new IllegalStateException(
          "theraply.ai.embeddings needs a url, a model and a dimension");
    }
    SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
    factory.setConnectTimeout(10_000);
    factory.setReadTimeout(30_000);
    RestClient.Builder configured = builder.requestFactory(factory);
    if (properties.apiKey() != null && !properties.apiKey().isBlank()) {
      configured = configured.defaultHeader("Authorization", "Bearer " + properties.apiKey());
    }
    this.http = configured.build();
    this.mapper = mapper;
    this.properties = properties;
  }

  @Override
  public String modelId() {
    return properties.model();
  }

  @Override
  public int dimension() {
    return properties.dimension();
  }

  @Override
  public float[] embed(String text) {
    return embedAll(List.of(text)).getFirst();
  }

  @Override
  public List<float[]> embedAll(List<String> texts) {
    String raw;
    try {
      raw =
          http.post()
              .uri(properties.url())
              .contentType(MediaType.APPLICATION_JSON)
              .body(Map.of("model", properties.model(), "input", texts))
              .retrieve()
              .body(String.class);
    } catch (RuntimeException e) {
      throw new com.theraply.shared.integration.IntegrationUnavailableException("embeddings");
    }

    JsonNode data = mapper.readTree(raw).path("data");
    if (!data.isArray() || data.size() != texts.size()) {
      throw new com.theraply.shared.integration.IntegrationUnavailableException("embeddings");
    }
    List<float[]> vectors = new ArrayList<>(texts.size());
    for (JsonNode item : data) {
      JsonNode values = item.path("embedding");
      float[] vector = new float[values.size()];
      for (int i = 0; i < values.size(); i++) {
        vector[i] = (float) values.get(i).asDouble();
      }
      if (vector.length != properties.dimension()) {
        throw new IllegalStateException(
            "The embedding model returned "
                + vector.length
                + " dimensions, configuration says "
                + properties.dimension());
      }
      vectors.add(vector);
    }
    return List.copyOf(vectors);
  }
}
