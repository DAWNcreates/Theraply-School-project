package com.theraply.ai.domain;

import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * The words the smart journal is allowed to use about someone (section 6.3).
 *
 * <p>A model asked to describe feelings will happily produce diagnostic-sounding labels. This is
 * the list that stops it: anything outside it is dropped, so what is stored and shown is always a
 * term the platform chose, in a vocabulary the product can translate and explain.
 *
 * <p>TODO(clinical-review): these terms are everyday feeling and topic words, deliberately not
 * clinical constructs. A clinician must confirm the list before any real use —
 * docs/OPEN_QUESTIONS.md #22.
 */
public final class InsightVocabulary {

  /** Feelings, in plain language. No diagnoses, no severity, no clinical constructs. */
  public static final Set<String> EMOTIONS =
      Set.of(
          "calm",
          "content",
          "hopeful",
          "grateful",
          "proud",
          "relieved",
          "tired",
          "restless",
          "sad",
          "lonely",
          "anxious",
          "overwhelmed",
          "frustrated",
          "angry",
          "guilty",
          "ashamed",
          "numb");

  /** What an entry is about. Topics, not judgments. */
  public static final Set<String> THEMES =
      Set.of(
          "sleep",
          "work",
          "study",
          "family",
          "friends",
          "relationship",
          "parenting",
          "health",
          "money",
          "self-care",
          "exercise",
          "therapy",
          "loss",
          "change",
          "identity");

  private InsightVocabulary() {}

  /** Keeps only the emotions in the vocabulary, lower-cased. Unknown terms are dropped. */
  public static List<String> filterEmotions(List<String> candidates) {
    return filter(candidates, EMOTIONS);
  }

  /** Keeps only the themes in the vocabulary, lower-cased. Unknown terms are dropped. */
  public static List<String> filterThemes(List<String> candidates) {
    return filter(candidates, THEMES);
  }

  private static List<String> filter(List<String> candidates, Set<String> allowed) {
    if (candidates == null) {
      return List.of();
    }
    return candidates.stream()
        .filter(java.util.Objects::nonNull)
        .map(term -> term.strip().toLowerCase(Locale.ROOT))
        .filter(allowed::contains)
        .distinct()
        .toList();
  }
}
