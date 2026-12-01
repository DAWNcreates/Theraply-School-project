package com.theraply.billing.api;

import com.theraply.billing.EntitlementService;
import com.theraply.billing.Feature;
import com.theraply.billing.SubscriptionStatus;
import com.theraply.billing.application.BillingService;
import com.theraply.billing.application.WebhookService;
import com.theraply.billing.domain.BillingEntities;
import com.theraply.billing.domain.Payment;
import com.theraply.billing.domain.Plan;
import com.theraply.billing.domain.Subscription;
import com.theraply.shared.money.Money;
import com.theraply.shared.ratelimit.RateLimited;
import com.theraply.shared.security.CurrentUser;
import com.theraply.shared.security.PublicEndpoint;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Plans, subscriptions, payments and gateway webhooks (section 5.14).
 *
 * <p>No card details reach this API. A charge is an amount and an idempotency key; the gateway
 * holds everything else, which is the only sound way to handle card data.
 */
@RestController
@RequestMapping("/api/v1/billing")
@Tag(name = "Billing")
class BillingController {

  @Schema(description = "A plan and what it grants.")
  record PlanResponse(
      UUID planId,
      String code,
      String name,
      long priceMinor,
      String currency,
      Plan.Interval interval,
      Plan.Audience audience,
      Set<Feature> features) {

    static PlanResponse of(Plan plan) {
      return new PlanResponse(
          plan.getId(),
          plan.getCode(),
          plan.getName(),
          plan.getPriceMinor(),
          plan.getCurrency(),
          plan.getInterval(),
          plan.getAudience(),
          plan.features());
    }
  }

  record SubscribeRequest(@NotNull UUID planId) {}

  record SubscriptionResponse(
      UUID subscriptionId,
      UUID planId,
      SubscriptionStatus status,
      Instant currentPeriodStart,
      Instant currentPeriodEnd,
      boolean cancelAtPeriodEnd) {

    static SubscriptionResponse of(Subscription subscription) {
      return new SubscriptionResponse(
          subscription.getId(),
          subscription.getPlanId(),
          subscription.getStatus(),
          subscription.getCurrentPeriodStart(),
          subscription.getCurrentPeriodEnd(),
          subscription.isCancelAtPeriodEnd());
    }
  }

  record SessionPaymentRequest(
      @NotNull UUID appointmentId,
      @Positive long amountMinor,
      @NotBlank @Size(min = 3, max = 3) String currency) {}

  record PaymentResponse(
      UUID paymentId,
      long amountMinor,
      String currency,
      Payment.Status status,
      Payment.Purpose purpose,
      String failureCode,
      Instant createdAt) {

    static PaymentResponse of(Payment payment) {
      return new PaymentResponse(
          payment.getId(),
          payment.getAmountMinor(),
          payment.getCurrency(),
          payment.getStatus(),
          payment.getPurpose(),
          payment.getFailureCode(),
          payment.getCreatedAt());
    }
  }

  record InvoiceResponse(
      UUID invoiceId, String number, long amountMinor, String currency, Instant issuedAt) {

    static InvoiceResponse of(BillingEntities.Invoice invoice) {
      return new InvoiceResponse(
          invoice.getId(),
          invoice.getNumber(),
          invoice.getAmountMinor(),
          invoice.getCurrency(),
          invoice.getIssuedAt());
    }
  }

  @Schema(description = "What the signed-in user may currently use.")
  record EntitlementResponse(Set<Feature> features) {}

  @Schema(description = "A simulated gateway callback.")
  record WebhookResponse(boolean accepted, boolean alreadyProcessed) {}

  private final BillingService billing;
  private final WebhookService webhooks;
  private final EntitlementService entitlements;

  BillingController(
      BillingService billing, WebhookService webhooks, EntitlementService entitlements) {
    this.billing = billing;
    this.webhooks = webhooks;
    this.entitlements = entitlements;
  }

  @GetMapping("/plans")
  @PreAuthorize("isAuthenticated()")
  @Operation(summary = "The plans on offer")
  List<PlanResponse> plans() {
    return billing.availablePlans().stream().map(PlanResponse::of).toList();
  }

  @GetMapping("/entitlements")
  @PreAuthorize("isAuthenticated()")
  @Operation(summary = "What I may currently use")
  EntitlementResponse entitlements() {
    return new EntitlementResponse(entitlements.featuresOf(CurrentUser.require().id()));
  }

  @PostMapping("/subscriptions")
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("isAuthenticated()")
  @RateLimited(value = "billing", scope = RateLimited.Scope.USER)
  @Operation(
      summary = "Subscribe to a plan",
      description =
          "Send an Idempotency-Key header. Retrying with the same key returns the original "
              + "outcome instead of charging again.")
  SubscriptionResponse subscribe(
      @Valid @RequestBody SubscribeRequest request,
      @RequestHeader(value = "Idempotency-Key", required = false) @Size(max = 200)
          String idempotencyKey) {

    return SubscriptionResponse.of(
        billing.subscribe(CurrentUser.require().id(), request.planId(), idempotencyKey));
  }

  @GetMapping("/subscriptions")
  @PreAuthorize("isAuthenticated()")
  @Operation(summary = "My subscriptions")
  List<SubscriptionResponse> subscriptions() {
    return billing.subscriptionsOf(CurrentUser.require().id()).stream()
        .map(SubscriptionResponse::of)
        .toList();
  }

  @PostMapping("/subscriptions/{subscriptionId}/cancel")
  @PreAuthorize("isAuthenticated()")
  @Operation(
      summary = "Cancel a subscription",
      description = "Takes effect at the end of the paid period, not immediately.")
  SubscriptionResponse cancel(@PathVariable UUID subscriptionId) {
    return SubscriptionResponse.of(billing.cancel(subscriptionId, CurrentUser.require().id()));
  }

  @PostMapping("/payments/session")
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("hasRole('PATIENT')")
  @RateLimited(value = "billing", scope = RateLimited.Scope.USER)
  @Operation(summary = "Pay for a single session")
  PaymentResponse payForSession(
      @Valid @RequestBody SessionPaymentRequest request,
      @RequestHeader(value = "Idempotency-Key", required = false) @Size(max = 200)
          String idempotencyKey) {

    return PaymentResponse.of(
        billing.payForSession(
            CurrentUser.require().id(),
            request.appointmentId(),
            Money.of(request.amountMinor(), request.currency()),
            idempotencyKey));
  }

  @GetMapping("/payments")
  @PreAuthorize("isAuthenticated()")
  @Operation(summary = "My payments")
  List<PaymentResponse> payments() {
    return billing.paymentsOf(CurrentUser.require().id()).stream()
        .map(PaymentResponse::of)
        .toList();
  }

  @GetMapping("/invoices")
  @PreAuthorize("isAuthenticated()")
  @Operation(summary = "My invoices")
  List<InvoiceResponse> invoices() {
    return billing.invoicesOf(CurrentUser.require().id()).stream()
        .map(InvoiceResponse::of)
        .toList();
  }

  /**
   * The gateway's callback. Unauthenticated because a payment provider cannot hold a user's bearer
   * token.
   *
   * <p>Three things have to hold before a callback is believed: it names the provider the
   * configured gateway speaks for, the gateway's adapter verifies its signature over the exact
   * bytes received, and its event id has not been seen before. The body is taken as a string rather
   * than a parsed object for the second of those — re-serialising a parsed payload changes the
   * bytes, and a signature check over different bytes proves nothing.
   *
   * <p>The fake gateway signs nothing and accepts everything, which is only tolerable because
   * {@code ProductionSafetyGuard} refuses to start production while it is active.
   */
  @PostMapping("/webhooks/{provider}")
  @PublicEndpoint("A payment gateway cannot present a bearer token; replay-safe by event id")
  @RateLimited("billing-webhook")
  @Operation(
      summary = "Gateway callback",
      description =
          "Body: `{\"eventId\": \"...\", \"eventType\": \"...\", \"data\": { ... }}`, read as "
              + "raw bytes so the provider's signature can be checked over exactly what it sent. "
              + "Idempotent on the event id: a redelivery is accepted and ignored rather than "
              + "applied twice.")
  WebhookResponse webhook(
      @PathVariable @Size(max = 40) String provider,
      @RequestHeader(name = "X-Signature", required = false) String signature,
      @RequestBody String rawBody) {

    WebhookService.Outcome outcome = webhooks.handle(provider, signature, rawBody);
    return new WebhookResponse(outcome.accepted(), outcome.alreadyProcessed());
  }
}
