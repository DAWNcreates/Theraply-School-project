package com.theraply.ai.application;

import com.theraply.ai.EmbeddingPort;
import com.theraply.content.ContentApi;
import com.theraply.identity.ConsentType;
import com.theraply.identity.IdentityApi;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Library items that resemble what the patient has been writing about (Phase 10).
 *
 * <p>The patient's side of the comparison is the average of their most recent indexed excerpts,
 * read with the same patient filter as everything else (N11). The library's side is the public text
 * of published items — title, summary and topics — so nothing private is ever embedded alongside
 * someone else's material.
 *
 * <p>Recommendations degrade rather than fail: without consent, without an embedding adapter or
 * without anything written yet, this returns nothing and the rule-based recommendations in the
 * content module still answer.
 */
@Service
public class ContentRecommendationService {

  private static final Logger log = LoggerFactory.getLogger(ContentRecommendationService.class);

  /** One suggestion and how close it was. */
  public record Suggestion(ContentApi.LibraryItem item, double similarity) {}

  private final JdbcClient jdbc;
  private final EmbeddingPort embeddings;
  private final ContentApi content;
  private final IdentityApi identity;
  private final AiSettingsService settings;
  private final Clock clock;

  ContentRecommendationService(
      JdbcClient jdbc,
      EmbeddingPort embeddings,
      ContentApi content,
      IdentityApi identity,
      AiSettingsService settings,
      Clock clock) {
    this.jdbc = jdbc;
    this.embeddings = embeddings;
    this.content = content;
    this.identity = identity;
    this.settings = settings;
    this.clock = clock;
  }

  /**
   * Embeds every published item that has no current vector.
   *
   * @return how many items were embedded
   */
  @Transactional
  public int refreshIndex() {
    List<ContentApi.LibraryItem> stale = new ArrayList<>();
    for (ContentApi.LibraryItem item : content.publishedItems()) {
      Integer current =
          jdbc.sql(
                  "select count(*) from ai_content_vector where item_id = ? and embedding_model = ?")
              .param(item.itemId())
              .param(embeddings.modelId())
              .query(Integer.class)
              .single();
      if (current == 0) {
        stale.add(item);
      }
    }
    if (stale.isEmpty()) {
      return 0;
    }
    List<float[]> vectors =
        embeddings.embedAll(stale.stream().map(ContentRecommendationService::describe).toList());
    for (int i = 0; i < stale.size(); i++) {
      jdbc.sql(
              """
              insert into ai_content_vector (item_id, embedding_model, dimension, embedding,
                                             updated_at)
              values (?, ?, ?, cast(? as vector), ?)
              on conflict (item_id) do update
                 set embedding_model = excluded.embedding_model,
                     dimension = excluded.dimension,
                     embedding = excluded.embedding,
                     updated_at = excluded.updated_at
              """)
          .param(stale.get(i).itemId())
          .param(embeddings.modelId())
          .param(vectors.get(i).length)
          .param(com.theraply.ai.infra.VectorLiterals.of(vectors.get(i)))
          .param(java.sql.Timestamp.from(clock.instant()))
          .update();
    }
    log.info("Embedded {} library items with {}", stale.size(), embeddings.modelId());
    return stale.size();
  }

  /** Suggestions for one patient, most similar first. Empty when there is nothing to go on. */
  @Transactional
  public List<Suggestion> recommend(UUID patientId, int limit) {
    if (!identity.hasActiveConsent(patientId, ConsentType.AI_PROCESSING)
        || !settings.forPatient(patientId).isPersonalRag()) {
      return List.of();
    }
    try {
      refreshIndex();
    } catch (RuntimeException e) {
      // Without an embedding adapter there is nothing to recommend from; that is not an error the
      // patient should see.
      log.debug("Content vectors unavailable: {}", e.getClass().getSimpleName());
      return List.of();
    }

    List<Scored> scored =
        jdbc.sql(
                """
                with profile as (
                    select avg(embedding) as centroid
                      from (select embedding
                              from ai_chunk
                             where patient_id = :patientId and embedding_model = :model
                             order by source_created_at desc
                             limit 20) recent
                )
                select v.item_id, 1 - (v.embedding <=> profile.centroid) as similarity
                  from ai_content_vector v, profile
                 where v.embedding_model = :model and profile.centroid is not null
                 order by v.embedding <=> profile.centroid
                 limit :limit
                """)
            .param("patientId", patientId)
            .param("model", embeddings.modelId())
            .param("limit", Math.max(1, limit))
            .query((rs, rowNum) -> new Scored(rs.getObject(1, UUID.class), rs.getDouble(2)))
            .list();

    if (scored.isEmpty()) {
      return List.of();
    }
    List<ContentApi.LibraryItem> items =
        content.publishedItems(scored.stream().map(Scored::itemId).toList());
    List<Suggestion> suggestions = new ArrayList<>(items.size());
    for (ContentApi.LibraryItem item : items) {
      scored.stream()
          .filter(s -> s.itemId().equals(item.itemId()))
          .findFirst()
          .ifPresent(s -> suggestions.add(new Suggestion(item, s.similarity())));
    }
    return List.copyOf(suggestions);
  }

  private static String describe(ContentApi.LibraryItem item) {
    return item.title()
        + "\n"
        + (item.summary() == null ? "" : item.summary())
        + "\n"
        + String.join(" ", item.topics());
  }

  private record Scored(UUID itemId, double similarity) {}
}
