package com.theraply.ai.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * The controlled vocabulary (section 6.3): the thing that stops a model inventing labels for
 * someone.
 */
class InsightVocabularyTest {

  @Test
  void termsOutsideTheVocabularyAreDropped() {
    List<String> filtered =
        InsightVocabulary.filterEmotions(
            Arrays.asList("anxious", "dysthymic", "bipolar", "severely depressed", null));

    assertThat(filtered).containsExactly("anxious");
  }

  @Test
  void matchingIgnoresCaseAndSurroundingSpace() {
    assertThat(InsightVocabulary.filterThemes(List.of("  SLEEP ", "Work")))
        .containsExactly("sleep", "work");
  }

  @Test
  void aTermIsNeverListedTwice() {
    assertThat(InsightVocabulary.filterThemes(List.of("sleep", "Sleep", "sleep")))
        .containsExactly("sleep");
  }

  @Test
  void nothingRecognisableIsAnEmptyListRatherThanAGuess() {
    assertThat(InsightVocabulary.filterEmotions(List.of("melancholic"))).isEmpty();
    assertThat(InsightVocabulary.filterThemes(null)).isEmpty();
  }

  /** The vocabulary is enforced by the type, not only by the parser. */
  @Test
  void anEmotionOutsideTheVocabularyCannotBeConstructed() {
    assertThatThrownBy(() -> new InsightEmotion("catastrophising", 0.5))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void intensityIsKeptWithinZeroAndOne() {
    assertThat(new InsightEmotion("calm", 4.2).getIntensity()).isEqualTo(1.0);
    assertThat(new InsightEmotion("calm", -1).getIntensity()).isEqualTo(0.0);
  }

  /** No clinical term slipped into either list: these are everyday words on purpose. */
  @Test
  void theVocabulariesHoldNoDiagnosticLanguage() {
    List<String> forbidden =
        List.of("depression", "anxiety disorder", "ptsd", "bipolar", "psychosis", "diagnosis");

    assertThat(InsightVocabulary.EMOTIONS).doesNotContainAnyElementsOf(forbidden);
    assertThat(InsightVocabulary.THEMES).doesNotContainAnyElementsOf(forbidden);
  }
}
