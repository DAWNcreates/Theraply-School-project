package com.theraply.notifications.infra;

import com.theraply.notifications.NotificationStatus;
import com.theraply.notifications.domain.Notification;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface NotificationRepository extends JpaRepository<Notification, UUID> {

  List<Notification> findByRecipientIdOrderByCreatedAtDesc(UUID recipientId, Limit limit);

  Optional<Notification> findByDedupeKey(String dedupeKey);

  long countByRecipientIdAndReadAtIsNull(UUID recipientId);

  @Query(
      """
      select n from Notification n
       where n.status = com.theraply.notifications.NotificationStatus.PENDING
         and n.scheduledFor <= :now
       order by n.scheduledFor
      """)
  List<Notification> findDue(@Param("now") Instant now, Limit limit);

  @Modifying(clearAutomatically = true, flushAutomatically = true)
  @Query(
      """
      update Notification n set n.readAt = :now
       where n.recipientId = :recipientId and n.readAt is null
      """)
  int markAllRead(@Param("recipientId") UUID recipientId, @Param("now") Instant now);

  List<Notification> findByRecipientIdAndStatus(UUID recipientId, NotificationStatus status);
}
