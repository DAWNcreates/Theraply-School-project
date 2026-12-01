package com.theraply.billing;

import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

/** The life of a subscription (section 5.14). */
public enum SubscriptionStatus {
  /** In a free trial. Entitles everything the plan grants. */
  TRIALING,
  /** Paid and current. */
  ACTIVE,
  /**
   * A payment failed. Still entitled, on purpose: cutting someone off from their therapist the
   * moment a card expires would be the wrong side of a billing problem to be strict about.
   */
  PAST_DUE,
  /** Cancelled by the subscriber. Entitlement ends when the paid period does. */
  CANCELLED,
  /** The period ran out. */
  EXPIRED;

  private static final Map<SubscriptionStatus, Set<SubscriptionStatus>> ALLOWED =
      Map.of(
          TRIALING, EnumSet.of(ACTIVE, CANCELLED, EXPIRED),
          ACTIVE, EnumSet.of(PAST_DUE, CANCELLED, EXPIRED),
          PAST_DUE, EnumSet.of(ACTIVE, CANCELLED, EXPIRED),
          CANCELLED, EnumSet.of(EXPIRED, ACTIVE),
          EXPIRED, EnumSet.of(ACTIVE, TRIALING));

  /** The explicit transition table (architecture rule 4). */
  public boolean canTransitionTo(SubscriptionStatus target) {
    return ALLOWED.getOrDefault(this, Set.of()).contains(target);
  }

  /**
   * Whether this status grants the plan's features.
   *
   * <p>PAST_DUE counts. A cancelled subscription also counts until its period ends, which the
   * caller checks against the clock — the status alone does not say whether that has happened.
   */
  public boolean grantsFeatures() {
    return this == TRIALING || this == ACTIVE || this == PAST_DUE || this == CANCELLED;
  }

  /** Whether the subscription is still live enough to be renewed rather than recreated. */
  public boolean isLive() {
    return this == TRIALING || this == ACTIVE || this == PAST_DUE;
  }
}
