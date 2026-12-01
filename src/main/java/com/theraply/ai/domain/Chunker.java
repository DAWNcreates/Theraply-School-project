package com.theraply.ai.domain;

import java.util.ArrayList;
import java.util.List;

/**
 * Splits a piece of writing into overlapping excerpts for embedding (section 6.2).
 *
 * <p>Pure and deterministic: the same text always produces the same excerpts, which is what makes
 * re-indexing idempotent and the isolation tests reproducible.
 *
 * <p>Sizes are in words rather than tokens. A token count is model-specific and would tie this
 * class to whichever tokenizer happens to be configured; words are a stable approximation, and the
 * brief's 300–500 tokens is roughly 200–380 words of English or French prose.
 */
public final class Chunker {

  private final int targetWords;
  private final int overlapWords;

  public Chunker(int targetWords, int overlapWords) {
    if (targetWords <= 0) {
      throw new IllegalArgumentException("targetWords must be positive");
    }
    if (overlapWords < 0 || overlapWords >= targetWords) {
      throw new IllegalArgumentException("overlapWords must be within [0, targetWords)");
    }
    this.targetWords = targetWords;
    this.overlapWords = overlapWords;
  }

  /**
   * The excerpts of one text, in order. Blank text yields nothing: an empty entry is not something
   * to retrieve.
   */
  public List<String> split(String text) {
    if (text == null || text.isBlank()) {
      return List.of();
    }
    String[] words = text.strip().split("\\s+");
    List<String> chunks = new ArrayList<>();
    int step = targetWords - overlapWords;
    for (int start = 0; start < words.length; start += step) {
      int end = Math.min(words.length, start + targetWords);
      chunks.add(String.join(" ", java.util.Arrays.copyOfRange(words, start, end)));
      if (end == words.length) {
        break;
      }
    }
    return List.copyOf(chunks);
  }
}
