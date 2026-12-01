package com.theraply.shared.privacy;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * How a module answers "what do you hold about this person, and remove it" (N12).
 *
 * <p>Each module implements this for itself, because only the module that owns a table knows what
 * in it belongs to the person and what belongs to someone else. The alternative — one class that
 * reaches into every schema — would be both a module-boundary violation and the easiest place in
 * the codebase to forget a table.
 *
 * <p>The {@code clinical} module deliberately does not implement this. Private therapist notes are
 * never exported and never handed to anyone but their author (N2); a patient's erasure does not
 * delete their therapist's clinical record either, which is the retention question in
 * docs/OPEN_QUESTIONS.md #6. {@code PrivateNoteIsolationTest} keeps that decision visible.
 */
public interface PersonalDataContributor {

  /** Where this contribution appears in the export, for example {@code journal}. */
  String sectionName();

  /**
   * Everything this module holds about the person, as plain values.
   *
   * <p>Returned rather than streamed: an export is a snapshot, and the volumes involved are one
   * person's own writing.
   */
  List<Map<String, Object>> export(UUID userId);

  /**
   * Removes or anonymises what this module holds, returning what it did, by area.
   *
   * <p>Implementations must be idempotent: erasure may be retried after a partial failure, and
   * running it twice must not be an error.
   */
  default Map<String, Integer> erase(UUID userId) {
    return Map.of();
  }
}
