package com.theraply.shared.vocabulary;

import com.theraply.shared.error.NotFoundException;
import com.theraply.shared.security.PublicEndpoint;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.context.MessageSource;
import org.springframework.context.NoSuchMessageException;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Serves the controlled vocabularies with translated labels, so clients never hard-code the lists.
 * Public: these are neutral reference data with nothing patient-specific in them.
 */
@RestController
@RequestMapping("/api/v1/reference")
@Tag(name = "Reference data")
class ReferenceController {

  /**
   * @param code the stable value stored in the database and sent back in requests
   * @param label the translation for the caller's language, falling back to the code
   */
  record Term(String code, String label) {}

  private static final Map<String, Class<? extends Enum<?>>> VOCABULARIES =
      Map.of(
          "concerns", Vocabularies.Concern.class,
          "goals", Vocabularies.TherapyGoal.class,
          "approaches", Vocabularies.Approach.class,
          "session-formats", Vocabularies.SessionFormat.class,
          "preference-strengths", Vocabularies.PreferenceStrength.class,
          "genders", Vocabularies.Gender.class,
          "communication-styles", Vocabularies.CommunicationStyle.class,
          "age-ranges", Vocabularies.AgeRange.class);

  private final MessageSource messages;

  ReferenceController(MessageSource messages) {
    this.messages = messages;
  }

  @GetMapping
  @PublicEndpoint("Neutral reference data")
  @Operation(summary = "List the available vocabularies")
  List<String> vocabularies() {
    return VOCABULARIES.keySet().stream().sorted().toList();
  }

  @GetMapping("/{vocabulary}")
  @PublicEndpoint("Neutral reference data")
  @Operation(summary = "Terms of one vocabulary, with labels in the requested language")
  List<Term> terms(@PathVariable String vocabulary) {
    Class<? extends Enum<?>> type = VOCABULARIES.get(vocabulary);
    if (type == null) {
      throw new NotFoundException();
    }
    Locale locale = LocaleContextHolder.getLocale();
    return List.of(type.getEnumConstants()).stream()
        .map(constant -> new Term(constant.name(), label(vocabulary, constant.name(), locale)))
        .toList();
  }

  private String label(String vocabulary, String code, Locale locale) {
    String key = "vocabulary." + vocabulary + "." + code;
    try {
      return messages.getMessage(key, null, locale);
    } catch (NoSuchMessageException e) {
      return code;
    }
  }
}
