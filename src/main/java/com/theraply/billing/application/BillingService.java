package com.theraply.billing.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.billing.SubscriptionStatus;
import com.theraply.billing.domain.BillingEntities;
import com.theraply.billing.domain.Payment;
import com.theraply.billing.domain.PaymentPort;
import com.theraply.billing.domain.Plan;
import com.theraply.billing.domain.Subscription;
import com.theraply.billing.infra.InvoiceRepository;
import com.theraply.billing.infra.PaymentRepository;
import com.theraply.billing.infra.PlanRepository;
import com.theraply.billing.infra.SubscriptionRepository;
import com.theraply.shared.error.NotFoundException;
import com.theraply.shared.money.Money;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Plans, subscriptions and payments (section 5.14).
 *
 * <p>Every money-moving operation is idempotent, because the alternative is charging someone twice
 * for the same thing. Two mechanisms, for two different replays: the caller's idempotency key
 * covers a client retrying a request whose answer it never saw, and the gateway's reference covers
 * a webhook redelivered by the provider. Both are unique columns, so the database settles the race
 * rather than a read-then-write check.
 */
@Service
public class BillingService {

  private static final List<SubscriptionStatus> LIVE =
      List.of(SubscriptionStatus.TRIALING, SubscriptionStatus.ACTIVE, SubscriptionStatus.PAST_DUE);

  private final PlanRepository plans;
  private final SubscriptionRepository subscriptions;
  private final PaymentRepository payments;
  private final InvoiceRepository invoices;
  private final PaymentPort gateway;
  private final AuditService audit;
  private final Clock clock;

  BillingService(
      PlanRepository plans,
      SubscriptionRepository subscriptions,
      PaymentRepository payments,
      InvoiceRepository invoices,
      PaymentPort gateway,
      AuditService audit,
      Clock clock) {
    this.plans = plans;
    this.subscriptions = subscriptions;
    this.payments = payments;
    this.invoices = invoices;
    this.gateway = gateway;
    this.audit = audit;
    this.clock = clock;
  }

  // --- plans ---

  @Transactional(readOnly = true)
  public List<Plan> availablePlans() {
    return plans.findByActiveTrue();
  }

  @Transactional
  public Plan createPlan(
      String code,
      String name,
      Money price,
      Plan.Interval interval,
      Plan.Audience audience,
      java.util.Set<com.theraply.billing.Feature> features) {
    return plans.save(new Plan(code, name, price, interval, audience, features, clock.instant()));
  }

  @Transactional(readOnly = true)
  public Plan requirePlan(UUID planId) {
    return plans.findById(planId).orElseThrow(NotFoundException::new);
  }

  // --- subscriptions ---

  /**
   * Subscribes a user to a plan, charging for the first period.
   *
   * <p>A free plan takes no payment: charging zero to a gateway is a round trip that can only fail.
   *
   * @throws com.theraply.shared.error.ApiException 409 when already subscribed to this plan, 422
   *     when the plan is inactive or the payment is declined
   */
  @Transactional
  public Subscription subscribe(UUID userId, UUID planId, String idempotencyKey) {
    Plan plan = requirePlan(planId);
    if (!plan.isActive()) {
      throw BillingErrors.planNotAvailable();
    }
    if (subscriptions.findLive(userId, planId, LIVE).isPresent()) {
      throw BillingErrors.alreadySubscribed();
    }

    Instant now = clock.instant();
    Instant periodEnd =
        plan.getInterval()
            .period()
            .map(period -> now.atZone(ZoneOffset.UTC).plus(period).toInstant())
            .orElse(null);

    if (!plan.isFree()) {
      Payment payment =
          charge(
              userId,
              plan.price(),
              Payment.Purpose.SUBSCRIPTION,
              null,
              null,
              idempotencyKey,
              "Subscription: " + plan.getCode());
      if (payment.getStatus() != Payment.Status.SUCCEEDED) {
        throw BillingErrors.paymentFailed(payment.getFailureCode());
      }
    }

    Subscription subscription =
        persist(
            new Subscription(
                userId,
                Subscription.SubjectType.USER,
                planId,
                SubscriptionStatus.ACTIVE,
                now,
                periodEnd,
                now));

    audit.record(
        new AuditEntry(
            "SUBSCRIPTION_STARTED",
            "SUBSCRIPTION",
            subscription.getId().toString(),
            userId,
            AuditOutcome.SUCCESS));
    return subscription;
  }

  /** Cancels at the end of the paid period; the subscriber keeps what they have paid for. */
  @Transactional
  public Subscription cancel(UUID subscriptionId, UUID userId) {
    Subscription subscription = requireOwn(subscriptionId, userId);
    try {
      subscription.cancelAtPeriodEnd(clock.instant());
    } catch (IllegalStateException e) {
      throw BillingErrors.subscriptionNotCancellable(subscription.getStatus().name());
    }
    audit.record(
        new AuditEntry(
            "SUBSCRIPTION_CANCELLED",
            "SUBSCRIPTION",
            subscriptionId.toString(),
            userId,
            AuditOutcome.SUCCESS));
    return subscriptions.save(subscription);
  }

  @Transactional(readOnly = true)
  public List<Subscription> subscriptionsOf(UUID userId) {
    return subscriptions.findBySubjectIdOrderByCreatedAtDesc(userId);
  }

  @Transactional(readOnly = true)
  public Subscription requireOwn(UUID subscriptionId, UUID userId) {
    return subscriptions
        .findById(subscriptionId)
        .filter(subscription -> subscription.getSubjectId().equals(userId))
        .orElseThrow(NotFoundException::new);
  }

  // --- payments ---

  /** Pay-per-session. */
  @Transactional
  public Payment payForSession(
      UUID payerId, UUID appointmentId, Money amount, String idempotencyKey) {
    return charge(
        payerId, amount, Payment.Purpose.SESSION, null, appointmentId, idempotencyKey, "Session");
  }

  /**
   * Charges, or returns the existing payment when this idempotency key has been seen.
   *
   * <p>The early return is the point: a client that retried because it never saw the first response
   * gets the original outcome, and the gateway is not called again.
   */
  Payment charge(
      UUID payerId,
      Money amount,
      Payment.Purpose purpose,
      UUID subscriptionId,
      UUID appointmentId,
      String idempotencyKey,
      String description) {

    if (idempotencyKey != null) {
      Optional<Payment> existing = payments.findByIdempotencyKey(idempotencyKey);
      if (existing.isPresent()) {
        return existing.get();
      }
    }

    Instant now = clock.instant();
    Payment payment =
        payments.saveAndFlush(
            new Payment(
                payerId, amount, purpose, subscriptionId, appointmentId, idempotencyKey, now));

    PaymentPort.ChargeResult result = gateway.charge(payerId, amount, description, idempotencyKey);

    if (result.succeeded()) {
      payment.succeed(result.providerRef(), now);
      issueInvoice(payment, now);
    } else {
      payment.fail(result.providerRef(), result.failureCode(), now);
    }

    audit.record(
        new AuditEntry(
            "PAYMENT_" + payment.getStatus().name(),
            "PAYMENT",
            payment.getId().toString(),
            payerId,
            result.succeeded() ? AuditOutcome.SUCCESS : AuditOutcome.FAILURE));
    return payments.save(payment);
  }

  @Transactional(readOnly = true)
  public List<Payment> paymentsOf(UUID payerId) {
    return payments.findByPayerIdOrderByCreatedAtDesc(payerId);
  }

  @Transactional(readOnly = true)
  public List<BillingEntities.Invoice> invoicesOf(UUID payerId) {
    return invoices.findByPayerIdOrderByIssuedAtDesc(payerId);
  }

  private void issueInvoice(Payment payment, Instant now) {
    invoices.save(
        new BillingEntities.Invoice(
            payment.getPayerId(),
            "INV-" + now.toEpochMilli() + "-" + payment.getId().toString().substring(0, 8),
            payment.getAmountMinor(),
            payment.getCurrency(),
            payment.getId(),
            now));
  }

  /** The unique index settles a race between two concurrent subscribe calls. */
  private Subscription persist(Subscription subscription) {
    try {
      return subscriptions.saveAndFlush(subscription);
    } catch (DataIntegrityViolationException e) {
      throw BillingErrors.alreadySubscribed();
    }
  }
}
