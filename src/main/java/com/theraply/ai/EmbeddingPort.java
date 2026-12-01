package com.theraply.ai;

import java.util.List;

/**
 * Turns text into a vector (section 6.0). Declared here in Phase 3 so matching can use the semantic
 * factor the moment an adapter exists, and degrade cleanly until then — no adapter is configured
 * yet, so callers inject it optionally and skip the factor when it is absent.
 *
 * <p>{@link #modelId()} and {@link #dimension()} are part of the contract because stored vectors
 * must record which model produced them: mixing models in one index silently returns nonsense, and
 * changing model means re-embedding (section 6.2, embeddings hygiene).
 *
 * <p>Callers are responsible for the consent check (N11) and for never sending private therapist
 * notes (N2).
 */
public interface EmbeddingPort {

  /** Stable identifier of the model, stored alongside every vector it produced. */
  String modelId();

  /** Length of the vectors this model produces. */
  int dimension();

  /** Embeds one text. Implementations must not log the text (N7). */
  float[] embed(String text);

  /** Embeds several texts in order, which lets an adapter batch its calls. */
  List<float[]> embedAll(List<String> texts);
}
