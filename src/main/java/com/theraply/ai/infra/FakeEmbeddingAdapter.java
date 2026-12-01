package com.theraply.ai.infra;

import com.theraply.ai.EmbeddingPort;
import com.theraply.shared.config.NonProductionComponent;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * A deterministic stand-in for a real embedding model, so tests and the demo run offline (6.0).
 *
 * <p>It hashes words into a fixed number of buckets and normalises the result. That gives real
 * lexical retrieval — an entry about sleep comes back for a question about sleep — and it is
 * perfectly reproducible, which is what the isolation and purge tests need.
 *
 * <p>What it deliberately does not do is understand meaning. Two sentences that say the same thing
 * in different words, or the same thing in English and French, are unrelated to this adapter. The
 * brief asks for a multilingual retrieval fixture; that is a property of the chosen model, so the
 * fixture test runs only when a real adapter is configured (see {@code MultilingualRetrievalTest}).
 */
@Component
@ConditionalOnProperty(
    name = "theraply.integrations.embeddings",
    havingValue = "fake",
    matchIfMissing = true)
class FakeEmbeddingAdapter implements EmbeddingPort, NonProductionComponent {

  private static final int DIMENSION = 256;

  @Override
  public String modelId() {
    return "fake-hash-256";
  }

  @Override
  public int dimension() {
    return DIMENSION;
  }

  @Override
  public float[] embed(String text) {
    float[] vector = new float[DIMENSION];
    if (text == null || text.isBlank()) {
      // A zero vector has no direction; give blank text a constant one so cosine distance is
      // defined rather than NaN.
      vector[0] = 1f;
      return vector;
    }
    for (String word : text.toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{N}]+")) {
      if (word.isEmpty()) {
        continue;
      }
      int bucket = Math.floorMod(fnv1a(word), DIMENSION);
      vector[bucket] += 1f;
    }
    return normalise(vector);
  }

  @Override
  public List<float[]> embedAll(List<String> texts) {
    return texts.stream().map(this::embed).toList();
  }

  private static float[] normalise(float[] vector) {
    double sum = 0;
    for (float value : vector) {
      sum += value * value;
    }
    double length = Math.sqrt(sum);
    if (length == 0) {
      vector[0] = 1f;
      return vector;
    }
    for (int i = 0; i < vector.length; i++) {
      vector[i] = (float) (vector[i] / length);
    }
    return vector;
  }

  /** FNV-1a: small, stable across runs and JVMs, which {@code String.hashCode} need not be. */
  private static int fnv1a(String word) {
    int hash = 0x811c9dc5;
    for (byte b : word.getBytes(StandardCharsets.UTF_8)) {
      hash ^= (b & 0xff);
      hash *= 0x01000193;
    }
    return hash;
  }
}
