package com.theraply.billing.domain;

import com.theraply.billing.SubscriptionStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.UUID;

/**
 * Someone's subscription to a plan (section 5.14).
 *
 * <p>The subject is a user or an organisation, said explicitly rather than inferred from which
 * nullable column happens to be set — an organisation plan entitles every member, and that is a
 * different lookup, not a special case of the personal one.
 */
@Entity
@Table(name = "subscription")
public class Subscription {

  public enum SubjectType {
    USER,
    ORGANIZATION
  }

  @Id private UUID id;

  @Column(name = "subject_id", nullable = false, updatable = false)
  private UUID subjectId;

  @Enumerated(EnumType.STRING)
  @Column(name = "subject_type", nullable = false, updatable = false)
  private SubjectType subjectType;

  @Column(name = "plan_id", nullable = false, updatable = false)
  private UUID planId;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private SubscriptionStatus status;

  @Column(name = "current_period_start", nullable = false)
  private Instant currentPeriodStart;

  /** Null for a plan with no interval — a one-off purchase does not expire. */
  @Column(name = "current_period_end")
  private Instant currentPeriodEnd;

  @Column(name = "cancel_at_period_end", nullable = false)
  private boolean cancelAtPeriodEnd;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected Subscription() {}

  public Subscription(
      UUID subjectId,
      SubjectType subjectType,
      UUID planId,
      SubscriptionStatus status,
      Instant periodStart,
      Instant periodEnd,
      Instant now) {
    this.id = UUID.randomUUID();
    this.subjectId = subjectId;
    this.subjectType = subjectType;
    this.planId = planId;
    this.status = status;
    this.currentPeriodStart = periodStart;
    this.currentPeriodEnd = periodEnd;
    this.createdAt = now;
    this.updatedAt = now;
  }

  /**
   * @throws IllegalStateException when the transition is not in the table
   */
  public void transitionTo(SubscriptionStatus target, Instant now) {
    if (status == target) {
      return;
    }
    if (!status.canTransitionTo(target)) {
      throw new IllegalStateException(
          "Cannot move a subscription from " + status + " to " + target);
    }
    this.status = target;
    this.updatedAt = now;
  }

  /** Cancels at the end of the paid period: the subscriber keeps what they have paid for. */
  public void cancelAtPeriodEnd(Instant now) {
    transitionTo(SubscriptionStatus.CANCELLED, now);
    this.cancelAtPeriodEnd = true;
  }

  public void renew(Instant periodStart, Instant periodEnd, Instant now) {
    this.status = SubscriptionStatus.ACTIVE;
    this.currentPeriodStart = periodStart;
    this.currentPeriodEnd = periodEnd;
    this.cancelAtPeriodEnd = false;
    this.updatedAt = now;
  }

  /**
   * Whether this subscription currently grants its plan's features.
   *
   * <p>Both halves matter: the status must grant, and the paid period must not have run out. A
   * cancelled subscription keeps working until the period ends, which is what the subscriber paid
   * for.
   */
  public boolean isEntitling(Instant now) {
    if (!status.grantsFeatures()) {
      return false;
    }
    return currentPeriodEnd == null || now.isBefore(currentPeriodEnd);
  }

  public boolean hasExpired(Instant now) {
    return currentPeriodEnd != null && !now.isBefore(currentPeriodEnd);
  }

  public UUID getId() {
    return id;
  }

  public UUID getSubjectId() {
    return subjectId;
  }

  public SubjectType getSubjectType() {
    return subjectType;
  }

  public UUID getPlanId() {
    return planId;
  }

  public SubscriptionStatus getStatus() {
    return status;
  }

  public Instant getCurrentPeriodStart() {
    return currentPeriodStart;
  }

  public Instant getCurrentPeriodEnd() {
    return currentPeriodEnd;
  }

  public boolean isCancelAtPeriodEnd() {
    return cancelAtPeriodEnd;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
