package com.theraply.identity.infra.jwt;

import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.interfaces.RSAPrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** RSA key pair supplied through configuration (environment variables) as PEM. */
@Component
@ConditionalOnProperty(name = "theraply.security.jwt.source", havingValue = "pem")
class PemJwtKeySource implements JwtKeySource {

  private final String keyId;
  private final RSAPrivateKey privateKey;
  private final RSAPublicKey publicKey;

  PemJwtKeySource(JwtProperties properties) {
    if (isBlank(properties.keyId())
        || isBlank(properties.privateKeyPem())
        || isBlank(properties.publicKeyPem())) {
      throw new IllegalStateException(
          "theraply.security.jwt.key-id, private-key-pem and public-key-pem are required");
    }
    this.keyId = properties.keyId();
    try {
      KeyFactory factory = KeyFactory.getInstance("RSA");
      this.privateKey =
          (RSAPrivateKey)
              factory.generatePrivate(
                  new PKCS8EncodedKeySpec(decode(properties.privateKeyPem(), "PRIVATE KEY")));
      this.publicKey =
          (RSAPublicKey)
              factory.generatePublic(
                  new X509EncodedKeySpec(decode(properties.publicKeyPem(), "PUBLIC KEY")));
    } catch (GeneralSecurityException | IllegalArgumentException e) {
      throw new IllegalStateException("JWT key material could not be parsed");
    }
  }

  @Override
  public String keyId() {
    return keyId;
  }

  @Override
  public RSAPrivateKey privateKey() {
    return privateKey;
  }

  @Override
  public RSAPublicKey publicKey() {
    return publicKey;
  }

  private static byte[] decode(String pem, String label) {
    String body =
        pem.replace("-----BEGIN " + label + "-----", "")
            .replace("-----END " + label + "-----", "")
            .replaceAll("\\s", "");
    return Base64.getDecoder().decode(body);
  }

  private static boolean isBlank(String value) {
    return value == null || value.isBlank();
  }
}
