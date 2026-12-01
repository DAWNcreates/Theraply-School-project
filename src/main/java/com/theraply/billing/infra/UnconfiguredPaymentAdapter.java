package com.theraply.billing.infra;

import com.theraply.billing.domain.PaymentPort;
import com.theraply.shared.integration.IntegrationUnavailableException;
import com.theraply.shared.money.Money;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Placeholder when no payment gateway is configured, so production starts and every other feature
 * works; charging then fails with 503.
 *
 * <p>It also speaks for no provider, which is what closes the webhook endpoint: with no real
 * gateway named, there is no provider whose callbacks this system should believe.
 */
@Configuration(proxyBeanMethods = false)
class UnconfiguredPaymentAdapter {

  @Bean
  @ConditionalOnMissingBean(PaymentPort.class)
  PaymentPort unconfiguredPaymentPort() {
    return new PaymentPort() {
      @Override
      public ChargeResult charge(
          UUID payerId, Money amount, String description, String idempotencyKey) {
        throw new IntegrationUnavailableException("payment");
      }

      @Override
      public ChargeResult refund(String providerRef, Money amount) {
        throw new IntegrationUnavailableException("payment");
      }

      @Override
      public boolean verifyCallback(String signatureHeader, String rawBody) {
        // Nothing to verify against, so nothing is believed.
        return false;
      }

      @Override
      public String provider() {
        return null;
      }
    };
  }
}
