package com.theraply.ai.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

/** Splitting text into overlapping excerpts (section 6.2). */
class ChunkerTest {

  private static String words(int count) {
    return IntStream.range(0, count)
        .mapToObj(i -> "w" + i)
        .reduce((a, b) -> a + " " + b)
        .orElse("");
  }

  @Test
  void shortTextIsOneExcerpt() {
    assertThat(new Chunker(100, 10).split("A short entry.")).containsExactly("A short entry.");
  }

  @Test
  void blankTextIsNoExcerptAtAll() {
    Chunker chunker = new Chunker(100, 10);

    assertThat(chunker.split("   ")).isEmpty();
    assertThat(chunker.split(null)).isEmpty();
  }

  @Test
  void longTextIsSplitWithOverlapSoNothingFallsBetweenTwoExcerpts() {
    List<String> chunks = new Chunker(10, 3).split(words(25));

    assertThat(chunks).hasSizeGreaterThan(2);
    assertThat(chunks.getFirst()).startsWith("w0 ").endsWith("w9");
    // The second excerpt starts inside the first: the overlap.
    assertThat(chunks.get(1)).startsWith("w7 ");
    assertThat(String.join(" ", chunks)).contains("w24");
  }

  @Test
  void theSameTextAlwaysProducesTheSameExcerpts() {
    Chunker chunker = new Chunker(12, 4);

    assertThat(chunker.split(words(40))).isEqualTo(chunker.split(words(40)));
  }

  @Test
  void anOverlapAsLargeAsTheChunkWouldNeverFinish() {
    assertThatThrownBy(() -> new Chunker(10, 10)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new Chunker(0, 0)).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void whitespaceIsNormalisedRatherThanCarriedIntoTheEmbedding() {
    assertThat(new Chunker(10, 2).split("  two   words\n\nhere  "))
        .containsExactly("two words here");
  }
}
