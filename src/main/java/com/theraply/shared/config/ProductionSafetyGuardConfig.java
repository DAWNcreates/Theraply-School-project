package com.theraply.shared.config;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;

/**
 * Activates the guard under {@code prod}. It runs after all singletons exist but before the web
 * server starts accepting traffic, so a violation aborts startup.
 */
@Configuration(proxyBeanMethods = false)
@Profile("prod")
class ProductionSafetyGuardConfig {

  @Bean
  ProductionSafetyGuard productionSafetyGuard(
      DemoProperties demo,
      ObjectProvider<NonProductionComponent> nonProductionComponents,
      ObjectProvider<ProductionCheck> checks) {
    return new ProductionSafetyGuard(
        demo, nonProductionComponents.stream().toList(), checks.stream().toList());
  }

  @Bean
  static SmartInitializingSingleton productionSafetyGuardRunner(
      ObjectProvider<ProductionSafetyGuard> guard) {
    return () -> guard.getObject().verify();
  }
}
