package com.theraply.ai;

import java.util.List;
import java.util.UUID;

/**
 * The patient's private vector index (section 6.2).
 *
 * <p>The patient id is a parameter of every method on purpose. There is no "search everything"
 * overload to reach for by accident, and the implementation puts the filter in the SQL, from the
 * authenticated principal — never from a prompt or a request body (N11).
 */
public interface VectorIndexPort {

  /** One stored excerpt and how close it was to the question. */
  record Match(
      UUID chunkId,
      AiSourceType sourceType,
      UUID sourceId,
      String title,
      String text,
      java.time.Instant sourceCreatedAt,
      double similarity) {

    /** N7: an excerpt of a journal entry is a journal entry. */
    @Override
    public String toString() {
      return "Match[chunkId=" + chunkId + ", sourceType=" + sourceType + "]";
    }
  }

  /** An excerpt on its way in. */
  record Upsert(
      UUID patientId,
      AiSourceType sourceType,
      UUID sourceId,
      int chunkIndex,
      String title,
      String text,
      java.time.Instant sourceCreatedAt,
      float[] embedding,
      String embeddingModel) {

    @Override
    public String toString() {
      return "Upsert[sourceType=" + sourceType + ", sourceId=" + sourceId + "]";
    }
  }

  /** Replaces every chunk of one source. Idempotent: re-indexing an entry is safe. */
  void replaceSource(UUID patientId, AiSourceType sourceType, UUID sourceId, List<Upsert> chunks);

  /** Removes one source's chunks, for example when the entry behind them is deleted. */
  void deleteSource(AiSourceType sourceType, UUID sourceId);

  /** Removes everything held for a patient, for consent withdrawal and erasure (N4, N12). */
  int deleteAllForPatient(UUID patientId);

  /**
   * Nearest excerpts to the query vector, within one patient and one embedding model.
   *
   * @param patientId whose index to search — from the principal, never from user input
   * @param allowedSources which source types may be retrieved at all
   * @param minSimilarity excerpts below this are not returned, so "nothing relevant" is a real
   *     answer rather than the least bad match
   */
  List<Match> search(
      UUID patientId,
      float[] query,
      String embeddingModel,
      List<AiSourceType> allowedSources,
      int topK,
      double minSimilarity);

  /** How many excerpts a patient has indexed. */
  long countForPatient(UUID patientId);
}
