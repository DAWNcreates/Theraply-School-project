package com.theraply.shared.crypto;

import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;
import org.springframework.stereotype.Component;

/**
 * JPA converter for sensitive text columns (journal bodies, private notes, worksheet answers,
 * session summaries, special-category preferences). Use with {@code @Convert(converter =
 * EncryptedStringConverter.class)}; never {@code autoApply}.
 */
@Converter
@Component
public class EncryptedStringConverter implements AttributeConverter<String, String> {

  private final FieldEncryptor encryptor;

  public EncryptedStringConverter(FieldEncryptor encryptor) {
    this.encryptor = encryptor;
  }

  @Override
  public String convertToDatabaseColumn(String attribute) {
    return encryptor.encrypt(attribute);
  }

  @Override
  public String convertToEntityAttribute(String dbData) {
    return encryptor.decrypt(dbData);
  }
}
