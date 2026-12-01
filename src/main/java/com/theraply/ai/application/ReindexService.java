package com.theraply.ai.application;

import com.theraply.ai.EmbeddingPort;
import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Rebuilds the vector index after the embedding model changes (section 6.0, embeddings hygiene).
 *
 * <p>Vectors from two models are not comparable, so a model change makes every existing vector
 * useless — not wrong-looking, just quietly meaningless. Retrieval already filters on the model
 * that produced a vector, which means the index degrades to "finds nothing" rather than "finds
 * nonsense" until this has run.
 *
 * <p>It re-indexes one patient at a time and reports what it did, so an operator can run it in
 * batches rather than as one transaction across a whole database.
 */
@Service
public class ReindexService {

  private static final Logger log = LoggerFactory.getLogger(ReindexService.class);

  /**
   * @param patientsProcessed how many patients were visited
   * @param sourcesIndexed how many sources were re-embedded
   * @param staleRemaining how many vectors still carry another model's name
   */
  public record Report(int patientsProcessed, int sourcesIndexed, long staleRemaining) {}

  private final JdbcClient jdbc;
  private final IndexingService indexing;
  private final EmbeddingPort embeddings;
  private final AuditService audit;

  ReindexService(
      JdbcClient jdbc, IndexingService indexing, EmbeddingPort embeddings, AuditService audit) {
    this.jdbc = jdbc;
    this.indexing = indexing;
    this.embeddings = embeddings;
    this.audit = audit;
  }

  /** How many indexed excerpts were produced by a model other than the current one. */
  @Transactional(readOnly = true)
  public long staleCount() {
    return jdbc.sql("select count(*) from ai_chunk where embedding_model <> ?")
        .param(embeddings.modelId())
        .query(Long.class)
        .single();
  }

  /**
   * Re-indexes up to {@code limit} patients that still have vectors from another model.
   *
   * <p>Audited as an administrative action. It touches every patient's private index, so it is not
   * something that should be possible to do unnoticed (N6).
   */
  @Transactional
  public Report reindexStale(int limit) {
    List<UUID> patients =
        jdbc.sql(
                """
                select distinct patient_id from ai_chunk
                 where embedding_model <> ?
                 limit ?
                """)
            .param(embeddings.modelId())
            .param(Math.max(1, limit))
            .query(UUID.class)
            .list();

    int sources = 0;
    for (UUID patientId : patients) {
      sources += indexing.reindexPatient(patientId);
    }
    log.info(
        "Reindexed {} patients ({} sources) onto model {}",
        patients.size(),
        sources,
        embeddings.modelId());
    audit.record(
        new AuditEntry("AI_REINDEX", "AI_INDEX", embeddings.modelId(), null, AuditOutcome.SUCCESS));
    return new Report(patients.size(), sources, staleCount());
  }

  /** Re-indexes one patient, for support and for tests. */
  @Transactional
  public Report reindexPatient(UUID patientId) {
    int sources = indexing.reindexPatient(patientId);
    audit.record(
        new AuditEntry(
            "AI_REINDEX", "PATIENT", patientId.toString(), patientId, AuditOutcome.SUCCESS));
    return new Report(1, sources, staleCount());
  }
}
