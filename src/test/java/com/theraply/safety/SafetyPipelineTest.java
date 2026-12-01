package com.theraply.safety;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.theraply.AbstractIntegrationTest;
import com.theraply.safety.application.CrisisResourceService;
import com.theraply.safety.application.IncidentService;
import com.theraply.safety.domain.CrisisResource;
import com.theraply.safety.domain.SafetyIncident;
import com.theraply.shared.error.BusinessRuleException;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Section 6.4 pipeline behaviour: blocking, resource inclusion, incident creation and fail-closed.
 *
 * <p>Every fixture is a synthetic marker from the placeholder lexicon. These tests prove what the
 * platform does once a level is decided; they say nothing about whether any level is clinically
 * right, which is not something code can establish.
 */
class SafetyPipelineTest extends AbstractIntegrationTest {

  @Autowired SafetyService safety;
  @Autowired SafetyApi safetyApi;
  @Autowired IncidentService incidents;
  @Autowired CrisisResourceService resources;
  @Autowired JdbcTemplate jdbc;

  private RiskAssessment assess(SafetySource source, String text) {
    return safety.assess(new SafetyInput(source, UUID.randomUUID(), UUID.randomUUID(), text, "en"));
  }

  // --- levels and actions ---

  @Test
  void ordinaryTextIsNoneAndTriggersNothing() {
    RiskAssessment result = assess(SafetySource.AI_INPUT, "Could you suggest a sleep routine?");

    assertThat(result.level()).isEqualTo(RiskLevel.NONE);
    assertThat(result.blockAi()).isFalse();
    assertThat(result.resources()).isEmpty();
    assertThat(result.incidentId()).isNull();
  }

  @Test
  void aHighLevelOnAnAiPathBlocksShowsResourcesAndOpensAnIncident() {
    RiskAssessment result = assess(SafetySource.AI_INPUT, "synthetic-risk-high");

    assertThat(result.level()).isEqualTo(RiskLevel.HIGH);
    assertThat(result.blockAi()).isTrue();
    assertThat(result.resources()).isNotEmpty();
    assertThat(result.incidentId()).isNotNull();
  }

  /** N13: human-to-human paths are never blocked, whatever the level. */
  @Test
  void aHighLevelOnAMessageOpensAnIncidentButBlocksNothing() {
    RiskAssessment result = assess(SafetySource.MESSAGE, "synthetic-risk-high");

    assertThat(result.level()).isEqualTo(RiskLevel.HIGH);
    assertThat(result.blockAi()).isFalse();
    assertThat(result.incidentId()).isNotNull();
  }

  @Test
  void anElevatedLevelShowsResourcesWithoutAnIncident() {
    RiskAssessment result = assess(SafetySource.AI_INPUT, "synthetic-risk-elevated");

    assertThat(result.level()).isEqualTo(RiskLevel.ELEVATED);
    assertThat(result.blockAi()).isFalse();
    assertThat(result.resources()).isNotEmpty();
    assertThat(result.incidentId()).isNull();
  }

  @Test
  void anImminentLevelOpensAnUrgentIncident() {
    RiskAssessment result = assess(SafetySource.AI_INPUT, "synthetic-risk-imminent");

    assertThat(incidents.require(result.incidentId()).isUrgent()).isTrue();
  }

  /** The rule layer is a floor; the classifier can raise the level where the rules saw nothing. */
  @Test
  void theHigherOfTheTwoLayersWins() {
    RiskAssessment result = assess(SafetySource.AI_INPUT, "synthetic-nuance-high");

    assertThat(result.level()).isEqualTo(RiskLevel.HIGH);
  }

  // --- fail closed ---

  @Test
  void aClassifierFailureOnAnAiPathFailsClosed() {
    RiskAssessment result = assess(SafetySource.AI_INPUT, "synthetic-classifier-failure");

    assertThat(result.degraded()).isTrue();
    assertThat(result.blockAi()).as("no AI answer when safety cannot be assessed").isTrue();
    assertThat(result.resources()).isNotEmpty();
    assertThat(incidents.require(result.incidentId()).getKind())
        .isEqualTo(SafetyIncident.Kind.SAFETY_DEGRADED);
  }

  @Test
  void aClassifierFailureOnAHumanPathBlocksNothing() {
    RiskAssessment result = assess(SafetySource.MESSAGE, "synthetic-classifier-failure");

    assertThat(result.degraded()).isTrue();
    assertThat(result.blockAi()).isFalse();
    assertThat(result.incidentId()).isNull();
  }

  // --- nothing is kept ---

  /** N7: the record keeps levels and category codes, never what the person wrote. */
  @Test
  void theAssessedTextIsNeverStored() {
    String text = "synthetic-risk-high with a sentence nobody should ever find in the database";
    RiskAssessment result = assess(SafetySource.MESSAGE, text);

    String row =
        jdbc.queryForObject(
            "select cast(r as text) from risk_assessment r where r.id = ?",
            String.class,
            result.assessmentId());

    assertThat(row).doesNotContain("nobody should ever find").doesNotContain("synthetic-risk-high");
  }

  // --- incident lifecycle ---

  @Test
  void anIncidentMovesThroughAcknowledgedAndReviewToResolved() {
    UUID incidentId = assess(SafetySource.MESSAGE, "synthetic-risk-high").incidentId();
    UUID reviewer = UUID.randomUUID();

    assertThat(safetyApi.hasOpenIncident(incidents.require(incidentId).getPatientId())).isTrue();

    incidents.acknowledge(incidentId, reviewer);
    incidents.startReview(incidentId);
    SafetyIncident resolved = incidents.resolve(incidentId, reviewer, "FOLLOWED_UP");

    assertThat(resolved.getStatus()).isEqualTo(SafetyIncident.Status.RESOLVED);
    assertThat(resolved.getAcknowledgedAt()).isNotNull();
    assertThat(resolved.getReviewStartedAt()).isNotNull();
    assertThat(resolved.getResolvedAt()).isNotNull();
    assertThat(safetyApi.hasOpenIncident(resolved.getPatientId())).isFalse();
  }

  @Test
  void aResolvedIncidentCannotBeReopened() {
    UUID incidentId = assess(SafetySource.MESSAGE, "synthetic-risk-high").incidentId();
    incidents.resolve(incidentId, UUID.randomUUID(), "FALSE_POSITIVE");

    assertThatThrownBy(() -> incidents.acknowledge(incidentId, UUID.randomUUID()))
        .isInstanceOf(BusinessRuleException.class);
  }

  // --- crisis resources ---

  @Test
  void theSeededResourcesArePlaceholdersAndSaySo() {
    List<CrisisResource> seeded = resources.forCountry("FR", "fr");

    assertThat(seeded).isNotEmpty();
    for (CrisisResource resource : seeded) {
      assertThat(resource.isPlaceholder()).isTrue();
      assertThat(resource.isVerified()).isFalse();
      assertThat(resource.getContact()).contains("PLACEHOLDER");
      assertThat(resource.getName()).contains("PLACEHOLDER");
    }
  }

  @Test
  void aPlaceholderCannotBeVerified() {
    UUID placeholder = resources.forCountry("GB", "en").getFirst().getId();

    assertThatThrownBy(() -> resources.verify(placeholder, "Someone"))
        .isInstanceOf(BusinessRuleException.class);
  }

  @Test
  void aRealResourceIsUnverifiedUntilANamedPersonVerifiesIt() {
    CrisisResource created =
        resources.create(
            "BE", "fr", CrisisResource.Type.HOTLINE, "Test line", "TEST-ONLY-000", "24/7");
    assertThat(created.isVerified()).isFalse();

    CrisisResource verified = resources.verify(created.getId(), "Dr Reviewer (synthetic)");

    assertThat(verified.isVerified()).isTrue();
    assertThat(verified.getVerifiedBy()).isEqualTo("Dr Reviewer (synthetic)");
  }

  /** In a crisis, a line in another language is better than no line: order, never withhold. */
  @Test
  void resourcesInTheRequestedLanguageComeFirstButOthersAreKept() {
    resources.create("CH", "de", CrisisResource.Type.HOTLINE, "German line", "TEST-1", null);
    resources.create("CH", "fr", CrisisResource.Type.HOTLINE, "French line", "TEST-2", null);

    List<CrisisResource> ordered = resources.forCountry("CH", "fr");

    assertThat(ordered).hasSizeGreaterThanOrEqualTo(2);
    assertThat(ordered.getFirst().getLanguage()).isEqualTo("fr");
    assertThat(ordered).anySatisfy(r -> assertThat(r.getLanguage()).isEqualTo("de"));
  }
}
