package com.theraply.messaging.infra;

import com.theraply.messaging.domain.Message;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface MessageRepository extends JpaRepository<Message, UUID> {

  /**
   * The newest page of a conversation.
   *
   * <p>Ordering is by {@code (sentAt, id)} rather than {@code sentAt} alone so that the order is
   * total: two messages sent in the same millisecond would otherwise be able to swap places between
   * two requests and a cursor could skip or repeat one.
   */
  @Query(
      """
      select m from Message m
       where m.conversationId = :conversationId
       order by m.sentAt desc, m.id desc
      """)
  List<Message> findLatest(@Param("conversationId") UUID conversationId, Limit limit);

  /** Every message in one conversation, oldest first, for export and erasure (N12). */
  List<Message> findByConversationIdOrderBySentAtAsc(UUID conversationId);

  /** The page strictly older than the cursor, using the same total order. */
  @Query(
      """
      select m from Message m
       where m.conversationId = :conversationId
         and (m.sentAt < :sentAt or (m.sentAt = :sentAt and m.id < :id))
       order by m.sentAt desc, m.id desc
      """)
  List<Message> findBefore(
      @Param("conversationId") UUID conversationId,
      @Param("sentAt") Instant sentAt,
      @Param("id") UUID id,
      Limit limit);

  /** Unread messages the given user received, for read receipts and counts. */
  @Query(
      """
      select m from Message m
       where m.conversationId = :conversationId
         and m.senderId <> :readerId
         and m.readAt is null
      """)
  List<Message> findUnreadFor(
      @Param("conversationId") UUID conversationId, @Param("readerId") UUID readerId);

  @Query(
      """
      select count(m) from Message m
       where m.conversationId = :conversationId
         and m.senderId <> :readerId
         and m.readAt is null
      """)
  long countUnreadFor(
      @Param("conversationId") UUID conversationId, @Param("readerId") UUID readerId);

  /**
   * Full-text search inside one conversation (ADR-0003, option A).
   *
   * <p>Two matchers, deliberately: {@code websearch_to_tsquery} against the accent-folded {@code
   * tsvector} handles whole words and quoted phrases, while the trigram similarity clause catches
   * substrings, typos and the partial words a person actually types into a search box. The
   * conversation id is bound as a parameter and the authorization check happens before this runs —
   * there is no code path that searches across conversations.
   */
  @Query(
      value =
          """
          select * from message m
           where m.conversation_id = :conversationId
             and m.body is not null
             and (m.search_vector @@ websearch_to_tsquery('simple', theraply_unaccent(:query))
                  or theraply_unaccent(lower(m.body)) like
                     '%' || theraply_unaccent(lower(:query)) || '%')
           order by m.sent_at desc, m.id desc
           limit :maxResults
          """,
      nativeQuery = true)
  List<Message> search(
      @Param("conversationId") UUID conversationId,
      @Param("query") String query,
      @Param("maxResults") int maxResults);

  /** Closes read receipts in one statement rather than loading every unread message. */
  @Modifying(clearAutomatically = true, flushAutomatically = true)
  @Query(
      """
      update Message m set m.readAt = :now
       where m.conversationId = :conversationId
         and m.senderId <> :readerId
         and m.readAt is null
      """)
  int markReadFor(
      @Param("conversationId") UUID conversationId,
      @Param("readerId") UUID readerId,
      @Param("now") Instant now);
}
