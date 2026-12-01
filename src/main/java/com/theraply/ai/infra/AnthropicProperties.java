package com.theraply.ai.infra;

import com.theraply.shared.privacy.Sensitive;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Where the real model lives and how to authenticate to it.
 *
 * <p>The key is a secret: it comes from the environment, it is never written to a configuration
 * file in the repository, and this record's {@code toString} does not contain it (N7).
 */
@ConfigurationProperties(prefix = "theraply.ai.anthropic")
@Sensitive
public record AnthropicProperties(String baseUrl, String apiKey) {

  public AnthropicProperties {
    baseUrl = baseUrl == null || baseUrl.isBlank() ? "https://api.anthropic.com" : baseUrl;
  }

  @Override
  public String toString() {
    return "AnthropicProperties[baseUrl="
        + baseUrl
        + ", apiKey="
        + (apiKey == null ? "absent" : "present")
        + "]";
  }
}
