package com.theraply.messaging.infra;

import com.theraply.messaging.domain.Conversation;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ConversationRepository extends JpaRepository<Conversation, UUID> {

  Optional<Conversation> findByCareRelationshipId(UUID careRelationshipId);

  @Query(
      """
      select c from Conversation c
       where c.patientId = :userId or c.therapistId = :userId
       order by c.lastMessageAt desc nulls last, c.createdAt desc
      """)
  List<Conversation> findForUser(@Param("userId") UUID userId);

  @Query(
      """
      select c from Conversation c
       where c.patientId = :patientId and c.therapistId = :therapistId
      """)
  Optional<Conversation> findBetween(
      @Param("patientId") UUID patientId, @Param("therapistId") UUID therapistId);
}
