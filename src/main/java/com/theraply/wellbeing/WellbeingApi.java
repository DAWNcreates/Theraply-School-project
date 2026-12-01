package com.theraply.wellbeing;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/**
 * What other modules may ask the wellbeing module.
 *
 * <p>Deliberately narrow, and deliberately free of content. The therapist workspace needs to know
 * <em>that</em> a patient has stopped checking in or has an overdue worksheet, never what they
 * wrote. Anything richer than a count or a timestamp goes through the scoped endpoints, where
 * {@code SharingPolicy} checks and audits the read.
 */
public interface WellbeingApi {

  /** When the patient last checked in, or empty if they never have. */
  Optional<Instant> lastCheckInAt(UUID patientId);

  /**
   * The patient's recent moods, newest first, for the decline rule. Bare numbers on the 1–10 scale:
   * no notes, no dates of anything else.
   */
  java.util.List<Integer> recentMoodScores(UUID patientId, int count);

  /** How many worksheets this patient has that are past their due date. */
  int overdueWorksheetCount(UUID patientId);

  /**
   * A journal entry's text, for the safety pipeline only (section 6.4), and only when it belongs to
   * the named patient. Assessing an entry shares it with nobody (N3).
   */
  Optional<String> journalTextForSafety(UUID entryId, UUID patientId);

  /**
   * A journal entry for the patient's own AI features (sections 6.2, 6.3), and only when it belongs
   * to the named patient.
   *
   * <p>This is not a hole in N3: the only thing built from it is the patient's own private index,
   * and the caller must hold their active AI_PROCESSING consent (N11). Nothing here reaches a
   * therapist.
   */
  Optional<JournalSource> journalEntryForAi(UUID entryId, UUID patientId);

  /** Every journal entry a patient has, for re-indexing after a model change. */
  java.util.List<UUID> journalEntryIds(UUID patientId);

  /** One entry as the AI features see it. */
  record JournalSource(UUID entryId, UUID patientId, String title, String body, Instant createdAt) {

    /** N7: the body is the most private writing in the product. */
    @Override
    public String toString() {
      return "JournalSource[entryId=" + entryId + "]";
    }
  }
}
