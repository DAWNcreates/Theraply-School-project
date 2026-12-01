package com.theraply.shared.i18n;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Properties;
import org.junit.jupiter.api.Test;

/** Every supported language must translate every message key (English and French). */
class MessagesCompletenessTest {

  private static final List<String> PROBLEM_CODES =
      List.of(
          "unauthenticated",
          "forbidden",
          "not-found",
          "conflict",
          "business-rule",
          "validation",
          "bad-request",
          "method-not-allowed",
          "unsupported-media-type",
          "internal");

  private static Properties load(String resource) throws IOException {
    Properties properties = new Properties();
    try (InputStream in = MessagesCompletenessTest.class.getResourceAsStream(resource);
        Reader reader = new InputStreamReader(in, StandardCharsets.UTF_8)) {
      properties.load(reader);
    }
    return properties;
  }

  @Test
  void frenchDefinesExactlyTheKeysOfEnglish() throws IOException {
    Properties en = load("/messages.properties");
    Properties fr = load("/messages_fr.properties");

    assertThat(fr.stringPropertyNames())
        .containsExactlyInAnyOrderElementsOf(en.stringPropertyNames());
  }

  @Test
  void noMessageIsBlank() throws IOException {
    Properties en = load("/messages.properties");
    Properties fr = load("/messages_fr.properties");

    for (String key : en.stringPropertyNames()) {
      assertThat(en.getProperty(key)).as("en " + key).isNotBlank();
      assertThat(fr.getProperty(key)).as("fr " + key).isNotBlank();
    }
  }

  /**
   * Catches a block of English pasted into the French file. Only full sentences are checked:
   * single-word vocabulary labels such as "Stress", "Audio" or "Direct" are legitimately identical
   * in both languages, and demanding a difference would force worse translations.
   */
  @Test
  void problemMessagesAreActuallyTranslated() throws IOException {
    Properties en = load("/messages.properties");
    Properties fr = load("/messages_fr.properties");

    for (String key : en.stringPropertyNames()) {
      if (key.startsWith("problem.")) {
        assertThat(fr.getProperty(key)).as("fr " + key).isNotEqualTo(en.getProperty(key));
      }
    }
  }

  @Test
  void everyProblemCodeHasATitleAndDetail() throws IOException {
    Properties en = load("/messages.properties");

    for (String code : PROBLEM_CODES) {
      assertThat(en.stringPropertyNames())
          .contains("problem." + code + ".title", "problem." + code + ".detail");
    }
  }
}
