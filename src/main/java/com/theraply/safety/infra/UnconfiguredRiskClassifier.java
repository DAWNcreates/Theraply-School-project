package com.theraply.safety.infra;

import com.theraply.safety.RiskClassifier;
import com.theraply.shared.integration.IntegrationUnavailableException;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Placeholder when no classifier is configured. It always throws, which is exactly right: the
 * safety service treats a classifier failure as fail-closed, so AI paths stay blocked until a real
 * classifier exists, and human messaging carries on untouched (N13).
 */
@Configuration(proxyBeanMethods = false)
class UnconfiguredRiskClassifier {

  // The method name must differ from the configuration class's own bean name, or Spring rejects
  // the definition as an override.

  @Bean
  @ConditionalOnMissingBean(RiskClassifier.class)
  RiskClassifier unconfiguredClassifier() {
    return new RiskClassifier() {
      @Override
      public Classification classify(String text, String language) {
        throw new IntegrationUnavailableException("risk-classifier");
      }

      @Override
      public String version() {
        return "unconfigured";
      }
    };
  }
}
