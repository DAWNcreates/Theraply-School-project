package com.theraply.billing.application;

import com.theraply.billing.EntitlementService;
import com.theraply.billing.Feature;
import com.theraply.billing.SubscriptionStatus;
import com.theraply.billing.domain.BillingEntities;
import com.theraply.billing.domain.Plan;
import com.theraply.billing.domain.Subscription;
import com.theraply.billing.infra.OrganizationMemberRepository;
import com.theraply.billing.infra.PlanRepository;
import com.theraply.billing.infra.SubscriptionRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Entitlement: the union of what the baseline grants, what the user's own live subscriptions grant,
 * and what any organisation they belong to grants (section 5.14).
 *
 * <p>A union rather than a precedence order, deliberately. A student covered by their university
 * who also pays for a premium tier should have both, and working out which plan "wins" is exactly
 * the kind of rule that produces a support ticket nobody can explain.
 *
 * <p>The lookup fails open for human contact. If this service throws — a database blip, a migration
 * mid-flight — a patient can still message and attend sessions, and only the paid extras are
 * withheld. Billing must not be able to cut someone off from their therapist by malfunctioning
 * (N13).
 */
@Service
class DefaultEntitlementService implements EntitlementService {

  private static final Logger log = LoggerFactory.getLogger(DefaultEntitlementService.class);

  /** Statuses worth loading: everything that might still entitle, expiry checked per row. */
  private static final List<SubscriptionStatus> MAYBE_ENTITLING =
      List.of(
          SubscriptionStatus.TRIALING,
          SubscriptionStatus.ACTIVE,
          SubscriptionStatus.PAST_DUE,
          SubscriptionStatus.CANCELLED);

  private final SubscriptionRepository subscriptions;
  private final PlanRepository plans;
  private final OrganizationMemberRepository memberships;
  private final BillingProperties properties;
  private final Clock clock;

  DefaultEntitlementService(
      SubscriptionRepository subscriptions,
      PlanRepository plans,
      OrganizationMemberRepository memberships,
      BillingProperties properties,
      Clock clock) {
    this.subscriptions = subscriptions;
    this.plans = plans;
    this.memberships = memberships;
    this.properties = properties;
    this.clock = clock;
  }

  @Override
  @Transactional(readOnly = true)
  public boolean canUse(UUID userId, Feature feature) {
    return featuresOf(userId).contains(feature);
  }

  @Override
  @Transactional(readOnly = true)
  public Set<Feature> featuresOf(UUID userId) {
    try {
      Set<Feature> granted = EnumSet.noneOf(Feature.class);
      granted.addAll(properties.baselineFeatures());

      Instant now = clock.instant();
      collectFrom(userId, granted, now);

      // An organisation plan entitles every member.
      for (BillingEntities.OrganizationMember membership : memberships.findByIdUserId(userId)) {
        collectFrom(membership.getOrganizationId(), granted, now);
      }
      return Set.copyOf(granted);
    } catch (RuntimeException e) {
      // Deliberately without the user id or the exception message (N7).
      log.error(
          "Entitlement lookup failed; falling back to the fail-open set ({})",
          e.getClass().getSimpleName());
      return properties.failOpenFeatures();
    }
  }

  @Override
  @Transactional(readOnly = true)
  public void require(UUID userId, Feature feature) {
    if (!canUse(userId, feature)) {
      throw BillingErrors.featureNotIncluded(feature.code());
    }
  }

  /** Adds whatever this subject's still-entitling subscriptions grant. */
  private void collectFrom(UUID subjectId, Set<Feature> granted, Instant now) {
    for (Subscription subscription :
        subscriptions.findBySubjectAndStatuses(subjectId, MAYBE_ENTITLING)) {
      if (!subscription.isEntitling(now)) {
        continue;
      }
      plans.findById(subscription.getPlanId()).map(Plan::features).ifPresent(granted::addAll);
    }
  }
}
