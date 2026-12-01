package com.theraply.billing.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.billing.SubscriptionStatus;
import com.theraply.billing.domain.BillingEntities;
import com.theraply.billing.domain.Payment;
import com.theraply.billing.domain.PaymentPort;
import com.theraply.billing.domain.Subscription;
import com.theraply.billing.infra.PaymentRepository;
import com.theraply.billing.infra.SubscriptionRepository;
import com.theraply.billing.infra.WebhookEventRepository;
import com.theraply.shared.error.NotFoundException;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/**
 * Gateway webhooks, which are what actually drive subscription state (section 5.14).
 *
 * <p>Payment providers redeliver. They redeliver on a timeout, on a non-2xx, and sometimes for no
 * reason at all, so a webhook handler that is not idempotent will eventually extend a subscription
 * twice or record a payment twice. Every event is written down under a unique {@code (provider,
 * eventId)} before it is acted on, and a redelivery finds that row and stops.
 *
 * <p>The outcome of a replay is deliberately "already processed, 200" rather than an error: telling
 * a provider that its retry failed invites more retries.
 */
@Service
public class WebhookService {

  /** What one delivery did, so the endpoint can answer honestly without leaking detail. */
  public record Outcome(boolean accepted, boolean alreadyProcessed, String eventType) {}

  private final WebhookEventRepository events;
  private final SubscriptionRepository subscriptions;
  private final PaymentRepository payments;
  private final PaymentPort gateway;
  private final AuditService audit;
  private final ObjectMapper mapper;
  private final Clock clock;

  WebhookService(
      WebhookEventRepository events,
      SubscriptionRepository subscriptions,
      PaymentRepository payments,
      PaymentPort gateway,
      AuditService audit,
      ObjectMapper mapper,
      Clock clock) {
    this.events = events;
    this.subscriptions = subscriptions;
    this.payments = payments;
    this.gateway = gateway;
    this.audit = audit;
    this.mapper = mapper;
    this.clock = clock;
  }

  /**
   * Records and applies one webhook.
   *
   * <p>The body arrives as the bytes the provider sent, because that is what a signature covers. It
   * is verified first, parsed second: nothing about an unverified callback is worth reading.
   *
   * @param signature whatever the provider sent in its signature header, or null
   * @param rawBody the callback body exactly as received
   */
  @Transactional
  public Outcome handle(String provider, String signature, String rawBody) {

    // Only the configured gateway's callbacks are believed. With no gateway configured the
    // provider is null and every callback is refused, so the unauthenticated endpoint cannot be
    // used to drive subscription state in a deployment that has no real provider behind it.
    if (gateway.provider() == null || !gateway.provider().equals(provider)) {
      throw new NotFoundException();
    }
    if (!gateway.verifyCallback(signature, rawBody)) {
      // Deliberately the same 404 as an unknown provider: an attacker probing the endpoint learns
      // nothing about whether the provider exists or their signature was merely wrong.
      audit.record(
          new AuditEntry(
              "BILLING_WEBHOOK_REJECTED", "WEBHOOK_EVENT", provider, null, AuditOutcome.FAILURE));
      throw new NotFoundException();
    }

    Map<String, Object> payload;
    String eventId;
    String eventType;
    try {
      var root = mapper.readTree(rawBody);
      eventId = root.path("eventId").asString("");
      eventType = root.path("eventType").asString("");
      payload =
          root.has("data") && root.get("data").isObject()
              ? mapper.convertValue(root.get("data"), new TypeReference<Map<String, Object>>() {})
              : Map.of();
    } catch (RuntimeException e) {
      throw new com.theraply.shared.error.BusinessRuleException(
          "invalid-webhook-payload", Map.of());
    }
    if (eventId.isBlank() || eventType.isBlank()) {
      throw new com.theraply.shared.error.BusinessRuleException(
          "invalid-webhook-payload", Map.of());
    }

    if (events.findByProviderAndEventId(provider, eventId).isPresent()) {
      return new Outcome(true, true, eventType);
    }

    Instant now = clock.instant();
    BillingEntities.WebhookEvent event;
    try {
      event =
          events.saveAndFlush(
              new BillingEntities.WebhookEvent(
                  provider, eventId, eventType, mapper.writeValueAsString(payload), now));
    } catch (DataIntegrityViolationException e) {
      // Two deliveries arrived at once; the unique index settled it and the other one is applying.
      return new Outcome(true, true, eventType);
    }

    apply(eventType, payload, now);
    event.markProcessed(now);
    events.save(event);

    audit.record(
        new AuditEntry(
            "BILLING_WEBHOOK_PROCESSED", "WEBHOOK_EVENT", eventId, null, AuditOutcome.SUCCESS));
    return new Outcome(true, false, eventType);
  }

  /**
   * Applies what the event means.
   *
   * <p>An unknown event type is accepted and ignored rather than refused: providers add event types
   * without asking, and answering them with an error would make them retry something this system
   * will never understand.
   */
  private void apply(String eventType, Map<String, Object> payload, Instant now) {
    switch (eventType) {
      case "payment.succeeded" -> settlePayment(payload, true, now);
      case "payment.failed" -> settlePayment(payload, false, now);
      case "subscription.renewed" -> renewSubscription(payload, now);
      case "subscription.payment_failed" ->
          moveSubscription(payload, SubscriptionStatus.PAST_DUE, now);
      case "subscription.cancelled" -> moveSubscription(payload, SubscriptionStatus.CANCELLED, now);
      default -> {
        // Recorded above, deliberately not acted on.
      }
    }
  }

  private void settlePayment(Map<String, Object> payload, boolean succeeded, Instant now) {
    String providerRef = string(payload, "providerRef");
    if (providerRef == null) {
      return;
    }
    // Keyed on the gateway's own reference, so the same settlement twice is the same settlement.
    Optional<Payment> found = payments.findByProviderRef(providerRef);
    found.ifPresent(
        payment -> {
          if (payment.isSettled()) {
            return;
          }
          if (succeeded) {
            payment.succeed(providerRef, now);
          } else {
            payment.fail(providerRef, string(payload, "failureCode"), now);
          }
          payments.save(payment);
        });
  }

  private void renewSubscription(Map<String, Object> payload, Instant now) {
    subscription(payload)
        .ifPresent(
            subscription -> {
              Instant end =
                  subscription.getCurrentPeriodEnd() == null
                      ? null
                      : now.atZone(ZoneOffset.UTC).plusMonths(1).toInstant();
              subscription.renew(now, end, now);
              subscriptions.save(subscription);
            });
  }

  private void moveSubscription(
      Map<String, Object> payload, SubscriptionStatus target, Instant now) {
    subscription(payload)
        .ifPresent(
            subscription -> {
              try {
                subscription.transitionTo(target, now);
                subscriptions.save(subscription);
              } catch (IllegalStateException e) {
                // A late or out-of-order delivery. Recorded, not applied, not an error.
                audit.record(
                    new AuditEntry(
                        "BILLING_WEBHOOK_TRANSITION_IGNORED",
                        "SUBSCRIPTION",
                        subscription.getId().toString(),
                        null,
                        AuditOutcome.DENIED));
              }
            });
  }

  private Optional<Subscription> subscription(Map<String, Object> payload) {
    String id = string(payload, "subscriptionId");
    if (id == null) {
      return Optional.empty();
    }
    try {
      return subscriptions.findById(UUID.fromString(id));
    } catch (IllegalArgumentException e) {
      return Optional.empty();
    }
  }

  private static String string(Map<String, Object> payload, String key) {
    Object value = payload.get(key);
    return value == null ? null : value.toString();
  }
}
