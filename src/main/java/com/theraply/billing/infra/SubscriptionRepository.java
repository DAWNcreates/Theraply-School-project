package com.theraply.billing.infra;

import com.theraply.billing.SubscriptionStatus;
import com.theraply.billing.domain.Subscription;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface SubscriptionRepository extends JpaRepository<Subscription, UUID> {

  /**
   * Every subscription of this subject that might still entitle something. Cancelled ones are
   * included because a cancelled subscription keeps working until its paid period ends.
   */
  @Query(
      """
      select s from Subscription s
       where s.subjectId = :subjectId and s.status in :statuses
      """)
  List<Subscription> findBySubjectAndStatuses(
      @Param("subjectId") UUID subjectId, @Param("statuses") List<SubscriptionStatus> statuses);

  List<Subscription> findBySubjectIdOrderByCreatedAtDesc(UUID subjectId);

  @Query(
      """
      select s from Subscription s
       where s.subjectId = :subjectId and s.planId = :planId and s.status in :statuses
      """)
  Optional<Subscription> findLive(
      @Param("subjectId") UUID subjectId,
      @Param("planId") UUID planId,
      @Param("statuses") List<SubscriptionStatus> statuses);

  /** Subscriptions whose paid period has run out, for the expiry sweep. */
  @Query(
      """
      select s from Subscription s
       where s.status in :statuses
         and s.currentPeriodEnd is not null
         and s.currentPeriodEnd <= :now
      """)
  List<Subscription> findRunOut(
      @Param("statuses") List<SubscriptionStatus> statuses, @Param("now") java.time.Instant now);
}
