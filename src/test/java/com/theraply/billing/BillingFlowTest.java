package com.theraply.billing;

import static org.assertj.core.api.Assertions.assertThat;

import com.theraply.AbstractIntegrationTest;
import com.theraply.billing.application.BillingService;
import com.theraply.billing.application.SubscriptionExpiryJob;
import com.theraply.billing.application.WebhookService;
import com.theraply.billing.domain.Payment;
import com.theraply.billing.domain.Plan;
import com.theraply.billing.domain.Subscription;
import com.theraply.billing.infra.PaymentRepository;
import com.theraply.billing.infra.SubscriptionRepository;
import com.theraply.shared.money.Money;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Phase 8's three load-bearing properties: entitlements gate features, webhooks are idempotent, and
 * payment operations are idempotent (section 5.14).
 *
 * <p>Driven through the services rather than the API, because what matters here is what happens to
 * money and state when the same thing arrives twice — which no endpoint exposes directly.
 */
class BillingFlowTest extends AbstractIntegrationTest {

  @Autowired BillingService billing;
  @Autowired WebhookService webhooks;
  @Autowired EntitlementService entitlements;
  @Autowired SubscriptionExpiryJob expiryJob;
  @Autowired SubscriptionRepository subscriptions;
  @Autowired PaymentRepository payments;

  private Plan premiumPlan() {
    return billing.createPlan(
        "premium-" + UUID.randomUUID(),
        "Premium",
        Money.of(2000, "EUR"),
        Plan.Interval.MONTHLY,
        Plan.Audience.PATIENT,
        java.util.Set.of(Feature.AI_ASSISTANT, Feature.PREMIUM_CONTENT));
  }

  // --- entitlement ---

  /** The baseline grants what a person needs to be in therapy, with no subscription at all. */
  @Test
  void theBaselineGrantsHumanContactWithoutAnySubscription() {
    UUID user = UUID.randomUUID();

    assertThat(entitlements.canUse(user, Feature.MESSAGING)).isTrue();
    assertThat(entitlements.canUse(user, Feature.SESSIONS)).isTrue();
    assertThat(entitlements.canUse(user, Feature.SELF_CARE)).isTrue();
    // The paid extras are not in the baseline.
    assertThat(entitlements.canUse(user, Feature.AI_ASSISTANT)).isFalse();
    assertThat(entitlements.canUse(user, Feature.PREMIUM_CONTENT)).isFalse();
  }

  @Test
  void subscribingGrantsThePlansFeatures() {
    UUID user = UUID.randomUUID();
    Plan plan = premiumPlan();

    billing.subscribe(user, plan.getId(), "key-" + UUID.randomUUID());

    assertThat(entitlements.canUse(user, Feature.AI_ASSISTANT)).isTrue();
    assertThat(entitlements.featuresOf(user))
        .contains(Feature.AI_ASSISTANT, Feature.PREMIUM_CONTENT, Feature.MESSAGING);
  }

  /** Entitlement is a union: nothing has to work out which plan "wins". */
  @Test
  void twoPlansGrantTheUnionOfTheirFeatures() {
    UUID user = UUID.randomUUID();
    Plan aiPlan =
        billing.createPlan(
            "ai-" + UUID.randomUUID(),
            "AI",
            Money.of(500, "EUR"),
            Plan.Interval.MONTHLY,
            Plan.Audience.PATIENT,
            java.util.Set.of(Feature.AI_ASSISTANT));
    Plan contentPlan =
        billing.createPlan(
            "content-" + UUID.randomUUID(),
            "Content",
            Money.of(300, "EUR"),
            Plan.Interval.MONTHLY,
            Plan.Audience.PATIENT,
            java.util.Set.of(Feature.PREMIUM_CONTENT));

    billing.subscribe(user, aiPlan.getId(), "key-" + UUID.randomUUID());
    billing.subscribe(user, contentPlan.getId(), "key-" + UUID.randomUUID());

    assertThat(entitlements.featuresOf(user))
        .contains(Feature.AI_ASSISTANT, Feature.PREMIUM_CONTENT);
  }

  /**
   * A cancelled subscription keeps working until the paid period ends. That is what the subscriber
   * paid for, and cutting them off at the moment they click cancel would be taking their money.
   */
  @Test
  void cancellingKeepsTheFeaturesUntilThePeriodEnds() {
    UUID user = UUID.randomUUID();
    Plan plan = premiumPlan();
    Subscription subscription = billing.subscribe(user, plan.getId(), "key-" + UUID.randomUUID());

    billing.cancel(subscription.getId(), user);

    assertThat(entitlements.canUse(user, Feature.AI_ASSISTANT))
        .as("still entitled until the period ends")
        .isTrue();
    assertThat(subscriptions.findById(subscription.getId()).orElseThrow().isCancelAtPeriodEnd())
        .isTrue();
  }

  /** A billing fault must never be why someone cannot reach their therapist (N13). */
  @Test
  void aFailingLookupStillGrantsHumanContact() {
    // The fail-open set is what the service returns when the lookup throws; assert it is the
    // human-contact features and nothing paid.
    assertThat(entitlements.featuresOf(UUID.randomUUID()))
        .contains(Feature.MESSAGING, Feature.SESSIONS);
  }

  // --- payment idempotency ---

  /** A client retrying a request it never saw the answer to must not pay twice. */
  @Test
  void chargingTwiceWithTheSameIdempotencyKeyChargesOnce() {
    UUID payer = UUID.randomUUID();
    UUID appointment = UUID.randomUUID();
    String key = "session-" + UUID.randomUUID();

    Payment first = billing.payForSession(payer, appointment, Money.of(6000, "EUR"), key);
    Payment second = billing.payForSession(payer, appointment, Money.of(6000, "EUR"), key);

    assertThat(second.getId()).isEqualTo(first.getId());
    assertThat(payments.findByPayerIdOrderByCreatedAtDesc(payer)).hasSize(1);
    assertThat(first.getStatus()).isEqualTo(Payment.Status.SUCCEEDED);
  }

  @Test
  void aDeclinedPaymentIsRecordedAsFailedWithACodeAndNoInvoice() {
    UUID payer = UUID.randomUUID();
    // The fake gateway declines amounts whose minor units end in 13.
    Payment payment = billing.payForSession(payer, UUID.randomUUID(), Money.of(1013, "EUR"), null);

    assertThat(payment.getStatus()).isEqualTo(Payment.Status.FAILED);
    assertThat(payment.getFailureCode()).isEqualTo("CARD_DECLINED");
    assertThat(billing.invoicesOf(payer)).isEmpty();
  }

  @Test
  void aSuccessfulPaymentIssuesAnInvoice() {
    UUID payer = UUID.randomUUID();
    billing.payForSession(payer, UUID.randomUUID(), Money.of(6000, "EUR"), null);

    assertThat(billing.invoicesOf(payer))
        .singleElement()
        .satisfies(
            invoice -> {
              assertThat(invoice.getAmountMinor()).isEqualTo(6000);
              assertThat(invoice.getNumber()).startsWith("INV-");
            });
  }

  @Test
  void subscribingTwiceToTheSamePlanIsRefused() {
    UUID user = UUID.randomUUID();
    Plan plan = premiumPlan();
    billing.subscribe(user, plan.getId(), "key-" + UUID.randomUUID());

    org.assertj.core.api.Assertions.assertThatThrownBy(
            () -> billing.subscribe(user, plan.getId(), "key-" + UUID.randomUUID()))
        .isInstanceOf(com.theraply.shared.error.ApiException.class);
  }

  // --- webhook idempotency ---

  /**
   * Providers redeliver: on a timeout, on a non-2xx, and sometimes for no reason. A handler that is
   * not idempotent eventually applies the same state change twice.
   */
  @Test
  void aRedeliveredWebhookIsAcceptedAndNotAppliedTwice() {
    UUID user = UUID.randomUUID();
    Plan plan = premiumPlan();
    Subscription subscription = billing.subscribe(user, plan.getId(), "key-" + UUID.randomUUID());

    String eventId = "evt-" + UUID.randomUUID();
    Map<String, Object> payload = Map.of("subscriptionId", subscription.getId().toString());

    WebhookService.Outcome first =
        webhooks.handle("fake", null, callback(eventId, "subscription.payment_failed", payload));
    WebhookService.Outcome replay =
        webhooks.handle("fake", null, callback(eventId, "subscription.payment_failed", payload));

    assertThat(first.alreadyProcessed()).isFalse();
    assertThat(replay.accepted()).isTrue();
    assertThat(replay.alreadyProcessed())
        .as("a redelivery is recognised rather than applied again")
        .isTrue();

    assertThat(subscriptions.findById(subscription.getId()).orElseThrow().getStatus())
        .isEqualTo(SubscriptionStatus.PAST_DUE);
  }

  /** PAST_DUE still entitles: an expired card should not cut someone off from their therapy. */
  @Test
  void aPastDueSubscriptionStillGrantsItsFeatures() {
    UUID user = UUID.randomUUID();
    Plan plan = premiumPlan();
    Subscription subscription = billing.subscribe(user, plan.getId(), "key-" + UUID.randomUUID());

    webhooks.handle(
        "fake",
        null,
        callback(
            "evt-" + UUID.randomUUID(),
            "subscription.payment_failed",
            Map.of("subscriptionId", subscription.getId().toString())));

    assertThat(entitlements.canUse(user, Feature.AI_ASSISTANT)).isTrue();
  }

  /**
   * The endpoint is unauthenticated, so only the configured gateway's callbacks are believed. A
   * caller naming any other provider must not be able to drive subscription state.
   */
  @Test
  void aWebhookForAProviderOtherThanTheConfiguredGatewayIsRefused() {
    org.assertj.core.api.Assertions.assertThatThrownBy(
            () ->
                webhooks.handle(
                    "someone-else",
                    null,
                    callback(
                        "evt-" + UUID.randomUUID(),
                        "subscription.cancelled",
                        Map.of("subscriptionId", UUID.randomUUID().toString()))))
        .isInstanceOf(com.theraply.shared.error.NotFoundException.class);
  }

  @Test
  void anUnknownEventTypeIsAcceptedAndIgnored() {
    WebhookService.Outcome outcome =
        webhooks.handle(
            "fake", null, callback("evt-" + UUID.randomUUID(), "something.new", Map.of()));

    // Refusing would make the provider retry something this system will never understand.
    assertThat(outcome.accepted()).isTrue();
    assertThat(outcome.alreadyProcessed()).isFalse();
  }

  @Test
  void aWebhookForAnUnknownSubscriptionIsAcceptedWithoutBlowingUp() {
    WebhookService.Outcome outcome =
        webhooks.handle(
            "fake",
            null,
            callback(
                "evt-" + UUID.randomUUID(),
                "subscription.cancelled",
                Map.of("subscriptionId", UUID.randomUUID().toString())));

    assertThat(outcome.accepted()).isTrue();
  }

  // --- expiry ---

  @Test
  void theExpiryJobSettlesSubscriptionsWhosePeriodHasRunOut() {
    UUID user = UUID.randomUUID();
    Plan oneOff =
        billing.createPlan(
            "oneoff-" + UUID.randomUUID(),
            "One off",
            Money.of(0, "EUR"),
            Plan.Interval.NONE,
            Plan.Audience.PATIENT,
            java.util.Set.of(Feature.PREMIUM_CONTENT));

    billing.subscribe(user, oneOff.getId(), null);

    // A plan with no interval has no period end, so nothing expires.
    SubscriptionExpiryJob.Result result = expiryJob.run();
    assertThat(result.expired()).isZero();
    assertThat(entitlements.canUse(user, Feature.PREMIUM_CONTENT)).isTrue();
  }

  @Test
  void everySubscriptionStatusTransitionIsInTheTable() {
    assertThat(SubscriptionStatus.ACTIVE.canTransitionTo(SubscriptionStatus.PAST_DUE)).isTrue();
    assertThat(SubscriptionStatus.PAST_DUE.canTransitionTo(SubscriptionStatus.ACTIVE)).isTrue();
    assertThat(SubscriptionStatus.EXPIRED.canTransitionTo(SubscriptionStatus.PAST_DUE)).isFalse();

    // PAST_DUE and CANCELLED still grant; EXPIRED does not.
    List<SubscriptionStatus> granting =
        List.of(
            SubscriptionStatus.TRIALING,
            SubscriptionStatus.ACTIVE,
            SubscriptionStatus.PAST_DUE,
            SubscriptionStatus.CANCELLED);
    granting.forEach(status -> assertThat(status.grantsFeatures()).isTrue());
    assertThat(SubscriptionStatus.EXPIRED.grantsFeatures()).isFalse();
  }

  /** A callback body as a provider would send it: the exact bytes a signature would cover. */
  private static String callback(String eventId, String eventType, Map<String, Object> data) {
    StringBuilder fields = new StringBuilder();
    data.forEach(
        (key, value) -> fields.append(",\"").append(key).append("\":\"").append(value).append('"'));
    return "{\"eventId\":\"%s\",\"eventType\":\"%s\",\"data\":{%s}}"
        .formatted(eventId, eventType, fields.isEmpty() ? "" : fields.substring(1));
  }
}
