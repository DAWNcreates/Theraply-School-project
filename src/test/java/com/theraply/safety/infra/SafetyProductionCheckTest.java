package com.theraply.safety.infra;

import static org.assertj.core.api.Assertions.assertThat;

import com.theraply.safety.application.SafetyProperties;
import org.junit.jupiter.api.Test;

/** Production must never be able to serve unverified crisis resources (section 6.4). */
class SafetyProductionCheckTest {

  @Test
  void servingUnverifiedResourcesIsAProductionViolation() {
    SafetyProductionCheck check =
        new SafetyProductionCheck(new SafetyProperties(null, true, "FR", false));

    assertThat(check.violations())
        .singleElement()
        .asString()
        .contains("serve-unverified-resources");
  }

  @Test
  void servingOnlyVerifiedResourcesPasses() {
    SafetyProductionCheck check =
        new SafetyProductionCheck(new SafetyProperties(null, false, "FR", false));

    assertThat(check.violations()).isEmpty();
  }
}
