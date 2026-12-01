package com.theraply.shared.crypto;

import com.theraply.shared.config.NonProductionComponent;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * Deterministic, publicly known development key. Convenient for demo, dev and tests; the {@code
 * prod} guard refuses to start while this bean exists.
 */
@Component
@ConditionalOnProperty(name = "theraply.crypto.provider", havingValue = "dev")
class DevKeyProvider implements KeyProvider, NonProductionComponent {

  static final String KEY_ID = "dev-1";

  private final SecretKey key = deriveKey();

  @Override
  public String activeKeyId() {
    return KEY_ID;
  }

  @Override
  public SecretKey key(String keyId) {
    if (!KEY_ID.equals(keyId)) {
      throw new UnknownKeyException(keyId);
    }
    return key;
  }

  @Override
  public String describe() {
    return "DevKeyProvider (development encryption key)";
  }

  private static SecretKey deriveKey() {
    try {
      byte[] digest =
          MessageDigest.getInstance("SHA-256")
              .digest("theraply-dev-only-encryption-key".getBytes(StandardCharsets.UTF_8));
      return new SecretKeySpec(digest, "AES");
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }
}
