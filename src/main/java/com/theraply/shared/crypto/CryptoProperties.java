package com.theraply.shared.crypto;

import java.util.Map;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Encryption settings.
 *
 * @param provider {@code dev} (deterministic development key, never for production) or {@code env}
 *     (keys supplied through the environment)
 * @param activeKeyId id of the key used for new encryptions ({@code env} provider)
 * @param keys key id to Base64-encoded 32-byte AES key ({@code env} provider)
 */
@ConfigurationProperties("theraply.crypto")
public record CryptoProperties(String provider, String activeKeyId, Map<String, String> keys) {

  public CryptoProperties {
    keys = keys == null ? Map.of() : Map.copyOf(keys);
  }

  /** Never print key material, even by accident. */
  @Override
  public String toString() {
    return "CryptoProperties[provider=" + provider + ", activeKeyId=" + activeKeyId + "]";
  }
}
