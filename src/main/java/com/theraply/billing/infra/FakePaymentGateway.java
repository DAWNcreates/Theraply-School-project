package com.theraply.billing.infra;

import com.theraply.billing.domain.PaymentPort;
import com.theraply.shared.config.NonProductionComponent;
import com.theraply.shared.money.Money;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * A stand-in gateway so demo and tests run offline. Active unless a real adapter is selected with
 * {@code theraply.integrations.payment}.
 *
 * <p>Idempotent on its own side, like a real gateway: charging twice with the same key returns the
 * same reference rather than taking the money twice. That is what lets the idempotency tests
 * exercise the real behaviour rather than a simplification of it.
 *
 * <p>An amount ending in {@code 13} is declined, which gives tests a deterministic failure without
 * a flag that production code would have to know about.
 */
@Component
@ConditionalOnProperty(
    name = "theraply.integrations.payment",
    havingValue = "fake",
    matchIfMissing = true)
class FakePaymentGateway implements PaymentPort, NonProductionComponent {

  /** Amounts whose minor units end in this are declined, for testing the failure path. */
  private static final long DECLINE_SUFFIX = 13;

  private final ConcurrentMap<String, String> chargesByKey = new ConcurrentHashMap<>();

  @Override
  public ChargeResult charge(
      UUID payerId, Money amount, String description, String idempotencyKey) {

    if (amount.amountMinor() % 100 == DECLINE_SUFFIX) {
      return ChargeResult.failed("fake-declined-" + UUID.randomUUID(), "CARD_DECLINED");
    }
    String reference =
        idempotencyKey == null
            ? "fake-" + UUID.randomUUID()
            : chargesByKey.computeIfAbsent(idempotencyKey, key -> "fake-" + UUID.randomUUID());
    return ChargeResult.succeeded(reference);
  }

  @Override
  public ChargeResult refund(String providerRef, Money amount) {
    return ChargeResult.succeeded("fake-refund-" + providerRef);
  }

  @Override
  public String provider() {
    return "fake";
  }

  /**
   * The fake signs nothing, so it accepts anything.
   *
   * <p>That is only tolerable because this adapter exists solely outside production, where {@code
   * ProductionSafetyGuard} refuses to start while it is active. A real adapter must do the real
   * check; {@code WebhookSignatureTest} pins that an adapter which refuses is obeyed.
   */
  @Override
  public boolean verifyCallback(String signatureHeader, String rawBody) {
    return true;
  }

  @Override
  public String describe() {
    return "FakePaymentGateway (no money moves; charges are simulated)";
  }
}
