package com.theraply.ai.infra;

import com.theraply.ai.AiSourceType;
import com.theraply.ai.VectorIndexPort;
import com.theraply.shared.crypto.FieldEncryptor;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * The pgvector implementation of the personal index (section 6.2).
 *
 * <p>Two things are load-bearing here and are the reason this is hand-written SQL rather than a
 * repository of derived queries:
 *
 * <ul>
 *   <li>the patient filter is in the {@code where} clause of the search itself, taken from the
 *       method parameter that the service fills from the authenticated principal (N11). There is no
 *       code path in this class that reads a vector without it;
 *   <li>the excerpt text is encrypted before it is written and decrypted after it is read (N5),
 *       which a JPA converter would do for an entity but not for a projection.
 * </ul>
 */
@Component
class PgVectorIndex implements VectorIndexPort {

  private final JdbcClient jdbc;
  private final FieldEncryptor encryptor;
  private final Clock clock;

  PgVectorIndex(JdbcClient jdbc, FieldEncryptor encryptor, Clock clock) {
    this.jdbc = jdbc;
    this.encryptor = encryptor;
    this.clock = clock;
  }

  @Override
  @Transactional
  public void replaceSource(
      UUID patientId, AiSourceType sourceType, UUID sourceId, List<Upsert> chunks) {
    deleteSource(sourceType, sourceId);
    Instant now = clock.instant();
    for (Upsert chunk : chunks) {
      if (!chunk.patientId().equals(patientId)) {
        throw new IllegalArgumentException("A chunk cannot be indexed under another patient");
      }
      jdbc.sql(
              """
              insert into ai_chunk (id, patient_id, source_type, source_id, chunk_index, text,
                                    title, source_created_at, embedding_model, dimension,
                                    embedding, created_at)
              values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, cast(? as vector), ?)
              -- Idempotent by (source, chunk index): re-indexing an entry replaces its excerpts,
              -- and two indexers racing on the same entry agree rather than collide.
              on conflict (source_type, source_id, chunk_index) do update
                 set patient_id = excluded.patient_id,
                     text = excluded.text,
                     title = excluded.title,
                     source_created_at = excluded.source_created_at,
                     embedding_model = excluded.embedding_model,
                     dimension = excluded.dimension,
                     embedding = excluded.embedding,
                     created_at = excluded.created_at
              """)
          .param(UUID.randomUUID())
          .param(patientId)
          .param(sourceType.name())
          .param(sourceId)
          .param(chunk.chunkIndex())
          .param(encryptor.encrypt(chunk.text()))
          .param(chunk.title() == null ? null : encryptor.encrypt(chunk.title()))
          .param(java.sql.Timestamp.from(chunk.sourceCreatedAt()))
          .param(chunk.embeddingModel())
          .param(chunk.embedding().length)
          .param(VectorLiterals.of(chunk.embedding()))
          .param(java.sql.Timestamp.from(now))
          .update();
    }
  }

  @Override
  @Transactional
  public void deleteSource(AiSourceType sourceType, UUID sourceId) {
    jdbc.sql("delete from ai_chunk where source_type = ? and source_id = ?")
        .param(sourceType.name())
        .param(sourceId)
        .update();
  }

  @Override
  @Transactional
  public int deleteAllForPatient(UUID patientId) {
    return jdbc.sql("delete from ai_chunk where patient_id = ?").param(patientId).update();
  }

  @Override
  @Transactional(readOnly = true)
  public List<Match> search(
      UUID patientId,
      float[] query,
      String embeddingModel,
      List<AiSourceType> allowedSources,
      int topK,
      double minSimilarity) {

    if (patientId == null) {
      throw new IllegalArgumentException("A search without a patient is not a search");
    }
    if (allowedSources.isEmpty() || topK <= 0) {
      return List.of();
    }
    List<String> sourceNames = allowedSources.stream().map(Enum::name).toList();

    // Cosine distance; similarity is 1 - distance. The model filter matters as much as the
    // patient filter: vectors from two models are not comparable, they are just numbers.
    List<Row> rows =
        jdbc.sql(
                """
                select id, source_type, source_id, title, text, source_created_at,
                       1 - (embedding <=> cast(:query as vector)) as similarity
                  from ai_chunk
                 where patient_id = :patientId
                   and embedding_model = :model
                   and source_type in (:sources)
                 order by embedding <=> cast(:query as vector)
                 limit :topK
                """)
            .param("query", VectorLiterals.of(query))
            .param("patientId", patientId)
            .param("model", embeddingModel)
            .param("sources", sourceNames)
            .param("topK", topK)
            .query(
                (rs, rowNum) ->
                    new Row(
                        rs.getObject("id", UUID.class),
                        AiSourceType.valueOf(rs.getString("source_type")),
                        rs.getObject("source_id", UUID.class),
                        rs.getString("title"),
                        rs.getString("text"),
                        rs.getObject("source_created_at", java.sql.Timestamp.class).toInstant(),
                        rs.getDouble("similarity")))
            .list();

    List<Match> matches = new ArrayList<>();
    for (Row row : rows) {
      if (row.similarity() < minSimilarity) {
        continue;
      }
      matches.add(
          new Match(
              row.id(),
              row.sourceType(),
              row.sourceId(),
              row.title() == null ? null : encryptor.decrypt(row.title()),
              encryptor.decrypt(row.text()),
              row.sourceCreatedAt(),
              row.similarity()));
    }
    return List.copyOf(matches);
  }

  @Override
  @Transactional(readOnly = true)
  public long countForPatient(UUID patientId) {
    return jdbc.sql("select count(*) from ai_chunk where patient_id = ?")
        .param(patientId)
        .query(Long.class)
        .single();
  }

  /** The row as it comes back: still encrypted, so it never leaves this class in this shape. */
  private record Row(
      UUID id,
      AiSourceType sourceType,
      UUID sourceId,
      String title,
      String text,
      Instant sourceCreatedAt,
      double similarity) {}
}
