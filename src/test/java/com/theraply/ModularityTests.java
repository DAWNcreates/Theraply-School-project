package com.theraply;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.modulith.core.ApplicationModules;
import org.springframework.modulith.docs.Documenter;

class ModularityTests {

  private static final Set<String> EXPECTED_MODULES =
      Set.of(
          "shared",
          "identity",
          "patients",
          "therapists",
          "care",
          "matching",
          "scheduling",
          "messaging",
          "sessions",
          "clinical",
          "wellbeing",
          "workspace",
          "content",
          "ai",
          "safety",
          "notifications",
          "billing",
          "admin",
          "audit");

  /**
   * The demo seeder and its endpoints sit in the application's root package and drive a dozen
   * modules' internals on purpose: they are composition, not domain, and they exist only when demo
   * seeding is switched on. They are excluded from the module graph rather than given a module of
   * their own, which would mean exposing services publicly for a demo's sake.
   */
  private final ApplicationModules modules =
      ApplicationModules.of(
          TheraplyApplication.class,
          com.tngtech.archunit.base.DescribedPredicate.describe(
              "demo composition",
              (com.tngtech.archunit.core.domain.JavaClass type) ->
                  type.getName().startsWith("com.theraply.Demo")));

  @Test
  void moduleBoundariesAreRespected() {
    modules.verify();
  }

  @Test
  void allModulesFromTheBriefExist() {
    Set<String> found =
        modules.stream().map(m -> m.getIdentifier().toString()).collect(Collectors.toSet());
    assertThat(found).containsExactlyInAnyOrderElementsOf(EXPECTED_MODULES);
  }

  @Test
  void writeModuleDocumentation() {
    new Documenter(modules).writeModulesAsPlantUml();
  }
}
