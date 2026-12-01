package com.theraply.safety.infra;

import com.theraply.safety.application.SafetyProperties;
import com.theraply.shared.config.ProductionCheck;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Component;

/**
 * Refuses to start production while unverified crisis resources could be served (section 6.4).
 *
 * <p>The placeholders seeded by the migration are in every database, production included; what
 * keeps them away from a person in crisis is the serving rule. This check makes that rule
 * non-optional in production, rather than a property someone can forget to set.
 */
@Component
class SafetyProductionCheck implements ProductionCheck {

  private final SafetyProperties properties;

  SafetyProductionCheck(SafetyProperties properties) {
    this.properties = properties;
  }

  @Override
  public List<String> violations() {
    List<String> violations = new ArrayList<>();
    if (properties.serveUnverifiedResources()) {
      violations.add(
          "theraply.safety.serve-unverified-resources is true: unverified and placeholder crisis "
              + "resources would be shown to patients");
    }
    return violations;
  }
}
