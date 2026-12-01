package com.theraply.ai.infra;

import com.theraply.shared.privacy.Sensitive;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Where an Ollama server lives — Ollama Cloud by default, or a local one — and how to authenticate.
 *
 * <p>The key is a secret: it comes from the environment, it is never written to a configuration
 * file in the repository, and this record's {@code toString} does not contain it (N7). A local
 * server needs no key.
 *
 * @param think how much the model reasons before answering ({@code low}, {@code medium}, {@code
 *     high} for gpt-oss); blank sends nothing and leaves the model's default
 */
@ConfigurationProperties(prefix = "theraply.ai.ollama")
@Sensitive
public record OllamaProperties(String baseUrl, String apiKey, String think) {

  public OllamaProperties {
    baseUrl = baseUrl == null || baseUrl.isBlank() ? "https://ollama.com" : baseUrl;
  }

  @Override
  public String toString() {
    return "OllamaProperties[baseUrl="
        + baseUrl
        + ", think="
        + think
        + ", apiKey="
        + (apiKey == null || apiKey.isBlank() ? "absent" : "present")
        + "]";
  }
}
