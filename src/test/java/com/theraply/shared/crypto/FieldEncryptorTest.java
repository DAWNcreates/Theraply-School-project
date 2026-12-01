package com.theraply.shared.crypto;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;

class FieldEncryptorTest {

  private static final String PLAINTEXT = "Je me sens mieux depuis la promenade ❤ (journal)";

  /** Mutable provider so tests can simulate key rotation. */
  private static final class RotatingKeys implements KeyProvider {
    private final Map<String, SecretKey> keys = new HashMap<>();
    private String active;

    RotatingKeys(String activeId) {
      addKey(activeId);
      this.active = activeId;
    }

    void addKey(String id) {
      byte[] raw = new byte[32];
      new SecureRandom().nextBytes(raw);
      keys.put(id, new SecretKeySpec(raw, "AES"));
    }

    void activate(String id) {
      this.active = id;
    }

    @Override
    public String activeKeyId() {
      return active;
    }

    @Override
    public SecretKey key(String keyId) {
      SecretKey key = keys.get(keyId);
      if (key == null) {
        throw new UnknownKeyException(keyId);
      }
      return key;
    }
  }

  private final RotatingKeys keys = new RotatingKeys("k1");
  private final FieldEncryptor encryptor = new FieldEncryptor(keys);

  @Test
  void roundTripsUnicodeText() {
    String stored = encryptor.encrypt(PLAINTEXT);
    assertThat(encryptor.decrypt(stored)).isEqualTo(PLAINTEXT);
  }

  @Test
  void roundTripsEmptyStringAndPassesNullThrough() {
    assertThat(encryptor.decrypt(encryptor.encrypt(""))).isEmpty();
    assertThat(encryptor.encrypt(null)).isNull();
    assertThat(encryptor.decrypt(null)).isNull();
  }

  @Test
  void storedValueIsVersionedCarriesKeyIdAndHidesPlaintext() {
    String stored = encryptor.encrypt(PLAINTEXT);
    assertThat(stored).startsWith("enc:v1:k1:").doesNotContain("promenade");
  }

  @Test
  void usesAFreshIvForEveryEncryption() {
    assertThat(encryptor.encrypt(PLAINTEXT)).isNotEqualTo(encryptor.encrypt(PLAINTEXT));
  }

  @Test
  void detectsTampering() {
    String stored = encryptor.encrypt(PLAINTEXT);
    int last = stored.length() - 1;
    char flipped = stored.charAt(last) == 'A' ? 'B' : 'A';
    String tampered = stored.substring(0, last) + flipped;
    assertThatThrownBy(() -> encryptor.decrypt(tampered)).isInstanceOf(EncryptionException.class);
  }

  @Test
  void rejectsPlaintextAndMalformedValues() {
    assertThatThrownBy(() -> encryptor.decrypt("just plain text"))
        .isInstanceOf(EncryptionException.class);
    assertThatThrownBy(() -> encryptor.decrypt("enc:v1:k1"))
        .isInstanceOf(EncryptionException.class);
    assertThatThrownBy(() -> encryptor.decrypt("enc:v1:k1:AAAA"))
        .isInstanceOf(EncryptionException.class);
  }

  @Test
  void oldValuesStayReadableAfterKeyRotation() {
    String oldValue = encryptor.encrypt(PLAINTEXT);

    keys.addKey("k2");
    keys.activate("k2");

    String newValue = encryptor.encrypt(PLAINTEXT);
    assertThat(newValue).startsWith("enc:v1:k2:");
    assertThat(encryptor.decrypt(oldValue)).isEqualTo(PLAINTEXT);
    assertThat(encryptor.decrypt(newValue)).isEqualTo(PLAINTEXT);
  }

  @Test
  void unknownKeyIdIsReported() {
    String stored = encryptor.encrypt(PLAINTEXT).replace(":k1:", ":gone:");
    assertThatThrownBy(() -> encryptor.decrypt(stored)).isInstanceOf(UnknownKeyException.class);
  }

  @Test
  void jpaConverterEncryptsOnWriteAndDecryptsOnRead() {
    EncryptedStringConverter converter = new EncryptedStringConverter(encryptor);
    String column = converter.convertToDatabaseColumn(PLAINTEXT);
    assertThat(column).startsWith("enc:v1:");
    assertThat(converter.convertToEntityAttribute(column)).isEqualTo(PLAINTEXT);
  }

  @Test
  void envKeyProviderValidatesKeyMaterial() {
    String valid = Base64.getEncoder().encodeToString(new byte[32]);
    String tooShort = Base64.getEncoder().encodeToString(new byte[16]);

    EnvKeyProvider provider =
        new EnvKeyProvider(new CryptoProperties("env", "a", Map.of("a", valid)));
    assertThat(provider.activeKeyId()).isEqualTo("a");
    assertThat(provider.key("a").getEncoded()).hasSize(32);

    assertThatThrownBy(
            () -> new EnvKeyProvider(new CryptoProperties("env", "a", Map.of("a", tooShort))))
        .hasMessageContaining("32 bytes");
    assertThatThrownBy(
            () -> new EnvKeyProvider(new CryptoProperties("env", "a", Map.of("a", "%%%"))))
        .hasMessageContaining("Base64");
    assertThatThrownBy(
            () -> new EnvKeyProvider(new CryptoProperties("env", "missing", Map.of("a", valid))))
        .hasMessageContaining("active-key-id");
    assertThatThrownBy(() -> new EnvKeyProvider(new CryptoProperties("env", null, Map.of())))
        .hasMessageContaining("active-key-id");
  }

  @Test
  void keyMaterialNeverAppearsInPropertiesToString() {
    String encoded = Base64.getEncoder().encodeToString(new byte[32]);
    CryptoProperties props = new CryptoProperties("env", "a", Map.of("a", encoded));
    assertThat(props.toString()).doesNotContain(encoded);
  }
}
