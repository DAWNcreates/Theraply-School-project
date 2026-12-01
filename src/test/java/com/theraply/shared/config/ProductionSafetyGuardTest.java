package com.theraply.shared.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import org.junit.jupiter.api.Test;

class ProductionSafetyGuardTest {

  private static final DemoProperties SEEDING_OFF = new DemoProperties(false);

  private static NonProductionComponent fake(String description) {
    return new NonProductionComponent() {
      @Override
      public String describe() {
        return description;
      }
    };
  }

  @Test
  void passesWhenNothingIsWrong() {
    ProductionSafetyGuard guard = new ProductionSafetyGuard(SEEDING_OFF, List.of(), List.of());

    assertThat(guard.violations()).isEmpty();
    assertThatCode(guard::verify).doesNotThrowAnyException();
  }

  @Test
  void failsWhenDemoSeedingIsEnabled() {
    ProductionSafetyGuard guard =
        new ProductionSafetyGuard(new DemoProperties(true), List.of(), List.of());

    assertThatThrownBy(guard::verify)
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("Demo data seeding is enabled");
  }

  @Test
  void failsWhenAFakeOrDevComponentIsActive() {
    ProductionSafetyGuard guard =
        new ProductionSafetyGuard(
            SEEDING_OFF, List.of(fake("FakeLlm"), fake("DevKeyProvider")), List.of());

    assertThatThrownBy(guard::verify)
        .hasMessageContaining("FakeLlm")
        .hasMessageContaining("DevKeyProvider");
  }

  @Test
  void failsWhenAModuleCheckReportsAViolation() {
    ProductionCheck unverifiedResources = () -> List.of("Crisis resources are unverified");
    ProductionSafetyGuard guard =
        new ProductionSafetyGuard(SEEDING_OFF, List.of(), List.of(unverifiedResources));

    assertThatThrownBy(guard::verify).hasMessageContaining("Crisis resources are unverified");
  }

  @Test
  void reportsEveryViolationAtOnce() {
    ProductionSafetyGuard guard =
        new ProductionSafetyGuard(
            new DemoProperties(true),
            List.of(fake("FakeLlm")),
            List.of(() -> List.of("weak salt")));

    assertThat(guard.violations()).hasSize(3);
  }
}
