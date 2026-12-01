package com.theraply.billing.application;

import com.theraply.billing.SubscriptionStatus;
import com.theraply.billing.domain.Subscription;
import com.theraply.billing.infra.SubscriptionRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Moves subscriptions whose paid period has run out to EXPIRED (section 5.14).
 *
 * <p>Entitlement already checks the period against the clock, so this job is tidying rather than
 * enforcement — nobody keeps access because it has not run yet. That is the right way round: a
 * scheduled job that is the only thing standing between a lapsed subscriber and a paid feature is a
 * job whose outage is a revenue incident.
 */
@Component
public class SubscriptionExpiryJob {

  /** What one run did, returned so tests can call {@link #run()} directly. */
  public record Result(int expired) {}

  private static final List<SubscriptionStatus> RUNNABLE =
      List.of(
          SubscriptionStatus.TRIALING,
          SubscriptionStatus.ACTIVE,
          SubscriptionStatus.PAST_DUE,
          SubscriptionStatus.CANCELLED);

  private final SubscriptionRepository subscriptions;
  private final Clock clock;

  SubscriptionExpiryJob(SubscriptionRepository subscriptions, Clock clock) {
    this.subscriptions = subscriptions;
    this.clock = clock;
  }

  /** Hourly, staggered away from the other jobs. */
  @Scheduled(cron = "0 20 * * * *", zone = "UTC")
  public void runScheduled() {
    run();
  }

  @Transactional
  public Result run() {
    Instant now = clock.instant();
    int expired = 0;

    for (Subscription subscription : subscriptions.findRunOut(RUNNABLE, now)) {
      try {
        subscription.transitionTo(SubscriptionStatus.EXPIRED, now);
        subscriptions.save(subscription);
        expired++;
      } catch (IllegalStateException e) {
        // Already settled by a webhook that arrived first; nothing to do.
      }
    }
    return new Result(expired);
  }
}
