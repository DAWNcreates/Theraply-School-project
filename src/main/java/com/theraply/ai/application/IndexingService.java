package com.theraply.ai.application;

import com.theraply.ai.AiSourceType;
import com.theraply.ai.EmbeddingPort;
import com.theraply.ai.VectorIndexPort;
import com.theraply.ai.domain.Chunker;
import com.theraply.identity.ConsentType;
import com.theraply.identity.IdentityApi;
import com.theraply.wellbeing.WellbeingApi;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Keeps the patient's private index in step with what they have written (section 6.2).
 *
 * <p>This is the only class that puts anything into the index, which makes it the one place where
 * "what may be embedded" is decided. It takes its material from {@link WellbeingApi}, which serves
 * the patient's own entries and nothing else: there is no code path from a private therapist note
 * to a vector, and {@code AiIsolationTest} proves it (N2).
 *
 * <p>Indexing is consent-gated (N11) and re-runnable: re-indexing an entry replaces its excerpts
 * rather than adding more, so an edit never leaves the old words behind.
 */
@Service
public class IndexingService {

  private static final Logger log = LoggerFactory.getLogger(IndexingService.class);

  private final VectorIndexPort index;
  private final EmbeddingPort embeddings;
  private final WellbeingApi wellbeing;
  private final IdentityApi identity;
  private final AiSettingsService settings;
  private final Chunker chunker;

  IndexingService(
      VectorIndexPort index,
      EmbeddingPort embeddings,
      WellbeingApi wellbeing,
      IdentityApi identity,
      AiSettingsService settings,
      AiProperties properties) {
    this.index = index;
    this.embeddings = embeddings;
    this.wellbeing = wellbeing;
    this.identity = identity;
    this.settings = settings;
    this.chunker = new Chunker(properties.chunk().targetWords(), properties.chunk().overlapWords());
  }

  /**
   * Indexes one journal entry, or removes it from the index if the patient has since turned the
   * feature off or withdrawn consent.
   *
   * @return true if the entry was indexed
   */
  @Transactional
  public boolean indexJournalEntry(UUID entryId, UUID patientId) {
    if (!isIndexingAllowed(patientId)) {
      index.deleteSource(AiSourceType.JOURNAL_ENTRY, entryId);
      return false;
    }
    var source = wellbeing.journalEntryForAi(entryId, patientId);
    if (source.isEmpty()) {
      index.deleteSource(AiSourceType.JOURNAL_ENTRY, entryId);
      return false;
    }
    WellbeingApi.JournalSource entry = source.get();
    List<String> texts = chunker.split(entry.body());
    if (texts.isEmpty()) {
      index.deleteSource(AiSourceType.JOURNAL_ENTRY, entryId);
      return false;
    }

    List<float[]> vectors = embeddings.embedAll(texts);
    List<VectorIndexPort.Upsert> upserts = new ArrayList<>(texts.size());
    for (int i = 0; i < texts.size(); i++) {
      upserts.add(
          new VectorIndexPort.Upsert(
              patientId,
              AiSourceType.JOURNAL_ENTRY,
              entryId,
              i,
              entry.title(),
              texts.get(i),
              entry.createdAt(),
              vectors.get(i),
              embeddings.modelId()));
    }
    index.replaceSource(patientId, AiSourceType.JOURNAL_ENTRY, entryId, upserts);
    log.debug("Indexed journal entry {} as {} excerpts", entryId, upserts.size());
    return true;
  }

  /** Removes one entry's excerpts. Safe to call for an entry that was never indexed. */
  @Transactional
  public void removeJournalEntry(UUID entryId) {
    index.deleteSource(AiSourceType.JOURNAL_ENTRY, entryId);
  }

  /** Everything held for one patient, for consent withdrawal and erasure (N4, N12). */
  @Transactional
  public int purge(UUID patientId) {
    int removed = index.deleteAllForPatient(patientId);
    log.info("Purged {} indexed excerpts for patient {}", removed, patientId);
    return removed;
  }

  /**
   * Rebuilds a patient's index from scratch, for the reindex command after a model change (section
   * 6.0, embeddings hygiene).
   *
   * @return how many sources were indexed
   */
  @Transactional
  public int reindexPatient(UUID patientId) {
    index.deleteAllForPatient(patientId);
    if (!isIndexingAllowed(patientId)) {
      return 0;
    }
    int indexed = 0;
    for (UUID entryId : wellbeing.journalEntryIds(patientId)) {
      if (indexJournalEntry(entryId, patientId)) {
        indexed++;
      }
    }
    return indexed;
  }

  /** Consent first, then the patient's own switch. Either one off means nothing is indexed. */
  public boolean isIndexingAllowed(UUID patientId) {
    return identity.hasActiveConsent(patientId, ConsentType.AI_PROCESSING)
        && settings.forPatient(patientId).isPersonalRag();
  }
}
