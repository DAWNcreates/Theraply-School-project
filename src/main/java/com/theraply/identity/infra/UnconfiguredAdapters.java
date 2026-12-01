package com.theraply.identity.infra;

import com.theraply.identity.domain.ExternalIdentity.Provider;
import com.theraply.identity.domain.IdentityTokenVerifier;
import com.theraply.identity.domain.OtpSender;
import com.theraply.shared.integration.IntegrationUnavailableException;
import java.util.Optional;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Placeholders for integrations with no adapter configured. They let the application start (so
 * every other feature works) and fail only when the missing integration is actually used, which is
 * clearer than an unsatisfied-dependency error at startup.
 *
 * <p>{@code @ConditionalOnMissingBean} is reliable here because these are {@code @Bean} methods and
 * the fake and real adapters are component-scanned classes, which are registered first.
 */
@Configuration(proxyBeanMethods = false)
class UnconfiguredAdapters {

  @Bean
  @ConditionalOnMissingBean(OtpSender.class)
  OtpSender unconfiguredOtpSender() {
    return (destination, code, locale) -> {
      throw new IntegrationUnavailableException("otp-sender");
    };
  }

  @Bean
  @ConditionalOnMissingBean(IdentityTokenVerifier.class)
  IdentityTokenVerifier unconfiguredIdentityTokenVerifier() {
    return new IdentityTokenVerifier() {
      @Override
      public Optional<VerifiedIdentity> verify(Provider provider, String idToken) {
        throw new IntegrationUnavailableException("identity-token-verifier");
      }
    };
  }
}
