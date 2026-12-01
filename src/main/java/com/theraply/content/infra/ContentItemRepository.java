package com.theraply.content.infra;

import com.theraply.content.domain.ContentItem;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ContentItemRepository extends JpaRepository<ContentItem, UUID> {

  /**
   * Items matching optional filters. Null means "no constraint" for each, which keeps one query
   * rather than a combinatorial set of finders. The status is a parameter rather than a literal:
   * nested-enum literals in JPQL are needlessly brittle.
   */
  @Query(
      """
      select distinct i from ContentItem i
       left join i.topics t
       where i.status = :status
         and (:language is null or i.language = :language)
         and (:type is null or i.type = :type)
         and (:topic is null or t = :topic)
         and (lower(i.title) like :pattern escape '!'
              or lower(coalesce(i.summary, '')) like :pattern escape '!')
       order by i.publishedAt desc
      """)
  List<ContentItem> search(
      @Param("status") ContentItem.Status status,
      @Param("language") String language,
      @Param("type") ContentItem.Type type,
      @Param("topic") String topic,
      @Param("pattern") String pattern,
      Limit limit);

  /** Published items on any of these topics, for the rule-based recommendation fallback. */
  @Query(
      """
      select distinct i from ContentItem i
       join i.topics t
       where i.status = :status
         and (:language is null or i.language = :language)
         and t in :topics
       order by i.publishedAt desc
      """)
  List<ContentItem> findByTopics(
      @Param("status") ContentItem.Status status,
      @Param("topics") List<String> topics,
      @Param("language") String language,
      Limit limit);
}
