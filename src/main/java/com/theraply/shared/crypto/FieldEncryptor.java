package com.theraply.shared.crypto;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.springframework.stereotype.Component;

/**
 * AES-256-GCM field encryption.
 *
 * <p>Stored format: {@code enc:v1:<keyId>:<base64url(iv || ciphertext+tag)>}. A fresh random 96-bit
 * IV is generated per value, and the key id travels with the value so keys can be rotated.
 */
@Component
public class FieldEncryptor {

  static final String PREFIX = "enc:v1:";
  private static final int IV_BYTES = 12;
  private static final int TAG_BITS = 128;
  private static final byte[] AAD = "theraply/field/v1".getBytes(StandardCharsets.UTF_8);

  private final KeyProvider keyProvider;
  private final SecureRandom random = new SecureRandom();

  public FieldEncryptor(KeyProvider keyProvider) {
    this.keyProvider = keyProvider;
  }

  public String encrypt(String plaintext) {
    if (plaintext == null) {
      return null;
    }
    String keyId = keyProvider.activeKeyId();
    try {
      byte[] iv = new byte[IV_BYTES];
      random.nextBytes(iv);
      Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
      cipher.init(Cipher.ENCRYPT_MODE, keyProvider.key(keyId), new GCMParameterSpec(TAG_BITS, iv));
      cipher.updateAAD(AAD);
      byte[] ciphertext = cipher.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
      byte[] payload =
          ByteBuffer.allocate(iv.length + ciphertext.length).put(iv).put(ciphertext).array();
      return PREFIX + keyId + ":" + Base64.getUrlEncoder().withoutPadding().encodeToString(payload);
    } catch (GeneralSecurityException e) {
      throw new EncryptionException("Encryption failed", e);
    }
  }

  public String decrypt(String stored) {
    if (stored == null) {
      return null;
    }
    if (!stored.startsWith(PREFIX)) {
      throw new EncryptionException("Value is not in the expected encrypted format", null);
    }
    String[] parts = stored.substring(PREFIX.length()).split(":", 2);
    if (parts.length != 2) {
      throw new EncryptionException("Malformed encrypted value", null);
    }
    try {
      SecretKey key = keyProvider.key(parts[0]);
      byte[] payload = Base64.getUrlDecoder().decode(parts[1]);
      if (payload.length <= IV_BYTES) {
        throw new EncryptionException("Malformed encrypted value", null);
      }
      Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
      cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, payload, 0, IV_BYTES));
      cipher.updateAAD(AAD);
      byte[] plain = cipher.doFinal(payload, IV_BYTES, payload.length - IV_BYTES);
      return new String(plain, StandardCharsets.UTF_8);
    } catch (GeneralSecurityException | IllegalArgumentException e) {
      // Do not surface details: they can hint at tampering or key state.
      throw new EncryptionException("Decryption failed", e);
    }
  }
}
