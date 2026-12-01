package com.theraply.ai.infra;

import com.theraply.shared.privacy.Sensitive;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Where the real embedding model lives (section 6.0).
 *
 * @param url the full endpoint URL
 * @param apiKey sent as a bearer token; from the environment, never from a file in the repository
 * @param model the model name sent with every request and stored on every vector
 * @param dimension how long the vectors are; a mismatch with the provider is a startup failure
 */
@ConfigurationProperties(prefix = "theraply.ai.embeddings")
@Sensitive
public record EmbeddingProperties(String url, String apiKey, String model, int dimension) {

  @Override
  public String toString() {
    return "EmbeddingProperties[url="
        + url
        + ", model="
        + model
        + ", dimension="
        + dimension
        + ", apiKey="
        + (apiKey == null ? "absent" : "present")
        + "]";
  }
}
