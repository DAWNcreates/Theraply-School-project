package com.theraply.shared.crypto;

import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * Keys supplied through configuration (environment variables in production). Validates at startup:
 * the active key must exist and every key must be exactly 32 bytes of Base64.
 */
@Component
@ConditionalOnProperty(name = "theraply.crypto.provider", havingValue = "env")
class EnvKeyProvider implements KeyProvider {

  private final String activeKeyId;
  private final Map<String, SecretKey> keys = new HashMap<>();

  EnvKeyProvider(CryptoProperties properties) {
    this.activeKeyId = properties.activeKeyId();
    properties.keys().forEach((id, encoded) -> keys.put(id, parse(id, encoded)));
    if (activeKeyId == null || !keys.containsKey(activeKeyId)) {
      throw new IllegalStateException(
          "theraply.crypto.active-key-id must reference a key defined in theraply.crypto.keys");
    }
  }

  @Override
  public String activeKeyId() {
    return activeKeyId;
  }

  @Override
  public SecretKey key(String keyId) {
    SecretKey key = keys.get(keyId);
    if (key == null) {
      throw new UnknownKeyException(keyId);
    }
    return key;
  }

  private static SecretKey parse(String id, String encoded) {
    byte[] raw;
    try {
      raw = Base64.getDecoder().decode(encoded);
    } catch (IllegalArgumentException e) {
      throw new IllegalStateException("Encryption key '" + id + "' is not valid Base64");
    }
    if (raw.length != 32) {
      throw new IllegalStateException(
          "Encryption key '" + id + "' must be 32 bytes (AES-256), got " + raw.length);
    }
    return new SecretKeySpec(raw, "AES");
  }
}
