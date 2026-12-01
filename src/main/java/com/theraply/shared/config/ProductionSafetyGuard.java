package com.theraply.shared.config;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;

/**
 * Fails application startup under the {@code prod} profile when the deployment is not production
 * safe: a fake or dev-only component is active, demo seeding is enabled, or a module-specific
 * {@link ProductionCheck} reports a violation.
 */
public class ProductionSafetyGuard {

  private final DemoProperties demo;
  private final Collection<? extends NonProductionComponent> nonProductionComponents;
  private final Collection<? extends ProductionCheck> checks;

  public ProductionSafetyGuard(
      DemoProperties demo,
      Collection<? extends NonProductionComponent> nonProductionComponents,
      Collection<? extends ProductionCheck> checks) {
    this.demo = demo;
    this.nonProductionComponents = nonProductionComponents;
    this.checks = checks;
  }

  public List<String> violations() {
    List<String> violations = new ArrayList<>();
    if (demo.seedingEnabled()) {
      violations.add("Demo data seeding is enabled (theraply.demo.seeding-enabled=true)");
    }
    for (NonProductionComponent component : nonProductionComponents) {
      violations.add("Non-production component is active: " + component.describe());
    }
    for (ProductionCheck check : checks) {
      violations.addAll(check.violations());
    }
    return List.copyOf(violations);
  }

  /**
   * Throws {@link IllegalStateException} listing every violation; messages never contain secrets.
   */
  public void verify() {
    List<String> violations = violations();
    if (!violations.isEmpty()) {
      throw new IllegalStateException(
          "ProductionSafetyGuard refused to start the application:\n - "
              + String.join("\n - ", violations));
    }
  }
}
