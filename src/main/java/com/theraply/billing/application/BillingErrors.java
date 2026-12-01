package com.theraply.billing.application;

import com.theraply.shared.error.ApiException;
import com.theraply.shared.error.BusinessRuleException;
import com.theraply.shared.error.ConflictException;
import java.util.Map;
import org.springframework.http.HttpStatus;

/** Failures specific to billing. */
public final class BillingErrors {

  private BillingErrors() {}

  /**
   * The feature is not in any plan covering this user.
   *
   * <p>402 rather than 403: this is not "you may not", it is "this is not included in what you
   * have", which is a different thing to say to someone and leads to a different screen.
   */
  public static ApiException featureNotIncluded(String feature) {
    return new PaymentRequired("feature-not-included", Map.of("feature", feature));
  }

  public static ApiException planNotAvailable() {
    return new BusinessRuleException("plan-not-available");
  }

  /** The same subject already has a live subscription to this plan. */
  public static ApiException alreadySubscribed() {
    return new ConflictException("already-subscribed", Map.of());
  }

  public static ApiException paymentFailed(String failureCode) {
    return new BusinessRuleException("payment-failed", Map.of("failureCode", failureCode));
  }

  public static ApiException subscriptionNotCancellable(String status) {
    return new BusinessRuleException("subscription-not-cancellable", Map.of("status", status));
  }

  private static final class PaymentRequired extends ApiException {

    private static final long serialVersionUID = 1L;

    private PaymentRequired(String code, Map<String, Object> properties) {
      super(HttpStatus.PAYMENT_REQUIRED, code, properties);
    }
  }
}
