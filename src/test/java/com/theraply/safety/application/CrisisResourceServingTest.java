package com.theraply.safety.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.theraply.audit.AuditService;
import com.theraply.safety.domain.CrisisResource;
import com.theraply.safety.infra.CrisisResourceRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * The serving rule that keeps unchecked numbers away from someone in crisis (section 6.4).
 *
 * <p>Production runs with {@code serveUnverifiedResources} off, which {@code SafetyProductionCheck}
 * enforces; this pins what "off" means.
 */
class CrisisResourceServingTest {

  private static final Clock CLOCK =
      Clock.fixed(Instant.parse("2026-06-01T00:00:00Z"), ZoneOffset.UTC);

  private static SafetyProperties properties(boolean serveUnverified) {
    return new SafetyProperties(null, serveUnverified, "FR", false);
  }

  private static CrisisResource resource(String name, boolean verified) {
    CrisisResource resource =
        new CrisisResource(
            "FR", "fr", CrisisResource.Type.HOTLINE, name, "TEST", null, CLOCK.instant());
    if (verified) {
      resource.verify("A named reviewer", CLOCK.instant());
    }
    return resource;
  }

  private static CrisisResourceService service(boolean serveUnverified, List<CrisisResource> rows) {
    CrisisResourceRepository repository = mock(CrisisResourceRepository.class);
    when(repository.findByCountryAndActiveTrue("FR")).thenReturn(rows);
    return new CrisisResourceService(
        repository, properties(serveUnverified), mock(AuditService.class), CLOCK);
  }

  @Test
  void withUnverifiedServingOffOnlyVerifiedResourcesAreReturned() {
    CrisisResourceService service =
        service(false, List.of(resource("Checked", true), resource("Unchecked", false)));

    assertThat(service.forCountry("FR", "fr"))
        .extracting(CrisisResource::getName)
        .containsExactly("Checked");
  }

  /** If nothing is verified, production shows nothing rather than something unchecked. */
  @Test
  void withNothingVerifiedProductionShowsNothingRatherThanAnUncheckedNumber() {
    CrisisResourceService service = service(false, List.of(resource("Unchecked", false)));

    assertThat(service.forCountry("FR", "fr")).isEmpty();
  }

  @Test
  void inDemoUnverifiedResourcesAreShownSoThePipelineIsVisible() {
    CrisisResourceService service = service(true, List.of(resource("Unchecked", false)));

    assertThat(service.forCountry("FR", "fr")).hasSize(1);
  }

  @Test
  void editingAVerifiedResourceMakesItUnverifiedAgain() {
    CrisisResource resource = resource("Checked", true);

    resource.update("Checked", "A-NEW-NUMBER", null, CrisisResource.Type.HOTLINE, CLOCK.instant());

    assertThat(resource.isVerified()).as("a changed number is an unchecked number").isFalse();
  }

  @Test
  void theEscalationPolicyDefaultsToTheBriefsTable() {
    SafetyProperties defaults = properties(false);

    assertThat(defaults.actionFor(com.theraply.safety.RiskLevel.LOW).openIncident()).isFalse();
    assertThat(defaults.actionFor(com.theraply.safety.RiskLevel.ELEVATED).notifyTherapist())
        .isTrue();
    assertThat(defaults.actionFor(com.theraply.safety.RiskLevel.HIGH).blockAi()).isTrue();
    assertThat(defaults.actionFor(com.theraply.safety.RiskLevel.IMMINENT).urgent()).isTrue();
  }
}
