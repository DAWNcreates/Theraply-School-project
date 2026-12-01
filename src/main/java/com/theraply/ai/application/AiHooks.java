package com.theraply.ai.application;

import com.theraply.identity.ConsentType;
import com.theraply.identity.ConsentWithdrawn;
import com.theraply.wellbeing.JournalEntryDeleted;
import com.theraply.wellbeing.JournalEntryWritten;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.modulith.events.ApplicationModuleListener;
import org.springframework.stereotype.Component;

/**
 * Keeps the AI module in step with what happens elsewhere (sections 6.2, 6.3).
 *
 * <p>Everything here runs after the other module's transaction has committed, and nothing here can
 * fail the thing that triggered it: a patient's entry is saved whether or not it can be indexed,
 * and a withdrawal succeeds whether or not the purge does. Failures are logged and retried by the
 * event publication registry rather than thrown back at the writer (N13).
 */
@Component
class AiHooks {

  private static final Logger log = LoggerFactory.getLogger(AiHooks.class);

  private final IndexingService indexing;
  private final SmartJournalService smartJournal;

  AiHooks(IndexingService indexing, SmartJournalService smartJournal) {
    this.indexing = indexing;
    this.smartJournal = smartJournal;
  }

  /** A new or edited entry is re-indexed and, if the patient opted in, re-analysed. */
  @ApplicationModuleListener
  void onJournalEntryWritten(JournalEntryWritten event) {
    indexing.indexJournalEntry(event.entryId(), event.patientId());
    if (smartJournal.isEnabled(event.patientId())) {
      smartJournal.analyse(event.entryId(), event.patientId());
    }
  }

  /** Derived data follows the source (N3). */
  @ApplicationModuleListener
  void onJournalEntryDeleted(JournalEntryDeleted event) {
    indexing.removeJournalEntry(event.entryId());
    smartJournal.removeForEntry(event.entryId());
  }

  /**
   * Withdrawing AI consent purges everything derived from it (N4).
   *
   * <p>Not "stops processing from now on": the vectors and insights that already exist were
   * produced under a consent that no longer holds, so they go.
   */
  @ApplicationModuleListener
  void onConsentWithdrawn(ConsentWithdrawn event) {
    if (event.type() != ConsentType.AI_PROCESSING) {
      return;
    }
    int removed = indexing.purge(event.userId());
    smartJournal.purge(event.userId());
    log.info(
        "AI consent withdrawn for {}: purged {} excerpts and all insights",
        event.userId(),
        removed);
  }
}
