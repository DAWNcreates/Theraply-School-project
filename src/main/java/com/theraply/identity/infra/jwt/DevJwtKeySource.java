package com.theraply.identity.infra.jwt;

import com.theraply.shared.config.NonProductionComponent;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.NoSuchAlgorithmException;
import java.security.interfaces.RSAPrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * Ephemeral RSA key generated at startup: tokens do not survive a restart, which is fine for demo,
 * dev and tests. The {@code prod} guard refuses to start while this bean exists.
 */
@Component
@ConditionalOnProperty(name = "theraply.security.jwt.source", havingValue = "dev")
class DevJwtKeySource implements JwtKeySource, NonProductionComponent {

  private final KeyPair pair = generate();
  private final String keyId = "dev-" + UUID.randomUUID();

  @Override
  public String keyId() {
    return keyId;
  }

  @Override
  public RSAPrivateKey privateKey() {
    return (RSAPrivateKey) pair.getPrivate();
  }

  @Override
  public RSAPublicKey publicKey() {
    return (RSAPublicKey) pair.getPublic();
  }

  @Override
  public String describe() {
    return "DevJwtKeySource (ephemeral JWT signing key)";
  }

  private static KeyPair generate() {
    try {
      KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
      generator.initialize(2048);
      return generator.generateKeyPair();
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }
}
