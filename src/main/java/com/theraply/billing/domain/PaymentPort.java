package com.theraply.billing.domain;

import com.theraply.shared.money.Money;
import java.util.UUID;

/**
 * The payment gateway (section 5.14).
 *
 * <p>No card details pass through this interface, and none are stored anywhere in this application.
 * The gateway holds them; this port exchanges an amount for a reference. Keeping card data out of
 * the system entirely is worth far more than any amount of care in handling it.
 */
public interface PaymentPort {

  /** What the gateway said. */
  record ChargeResult(boolean succeeded, String providerRef, String failureCode) {

    public static ChargeResult succeeded(String providerRef) {
      return new ChargeResult(true, providerRef, null);
    }

    public static ChargeResult failed(String providerRef, String failureCode) {
      return new ChargeResult(false, providerRef, failureCode);
    }
  }

  /**
   * Charges the payer.
   *
   * @param idempotencyKey passed to the gateway so a retry of this same request does not charge
   *     twice on their side either
   */
  ChargeResult charge(UUID payerId, Money amount, String description, String idempotencyKey);

  /** Refunds a previous charge. */
  ChargeResult refund(String providerRef, Money amount);

  /** Which provider this adapter speaks to, matching the webhook path segment. */
  String provider();

  /**
   * Whether a callback really came from the gateway.
   *
   * <p>The raw body is passed rather than a parsed object because a signature covers the exact
   * bytes that were sent: re-serialising a parsed payload changes them, and a check over
   * re-serialised bytes proves nothing.
   *
   * <p>Only the adapter knows the scheme — a header name, a hash, a tolerance window — so the
   * decision lives here rather than in the service, which simply refuses whatever comes back false.
   *
   * @param signatureHeader the value the provider sent, or null when it sent none
   * @param rawBody the callback body exactly as received
   */
  boolean verifyCallback(String signatureHeader, String rawBody);
}
