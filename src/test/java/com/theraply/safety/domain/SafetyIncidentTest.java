package com.theraply.safety.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.theraply.safety.RiskLevel;
import com.theraply.safety.SafetySource;
import io.qameta.allure.TmsLink;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Safety incident lifecycle (TC-UNIT-ADM-003). BRIEF §6.4 orders the states OPEN → ACKNOWLEDGED →
 * IN_REVIEW → RESOLVED; skipping forward (closing a false positive straight away) is allowed, going
 * back never is.
 */
@TmsLink("TC-UNIT-ADM-003")
@DisplayName("TC-UNIT-ADM-003 Safety incident lifecycle")
class SafetyIncidentTest {

  private static final Instant OPENED = Instant.parse("2026-10-18T09:00:00Z");
  private static final UUID ADMIN = UUID.randomUUID();

  private static SafetyIncident newIncident() {
    return new SafetyIncident(
        UUID.randomUUID(),
        UUID.randomUUID(),
        SafetyIncident.Kind.RISK,
        RiskLevel.HIGH,
        false,
        SafetySource.MESSAGE,
        UUID.randomUUID(),
        OPENED);
  }

  @Test
  @DisplayName("TC-UNIT-ADM-003 the nominal path is timestamped at every step")
  void nominalPathIsTimestamped() {
    SafetyIncident incident = newIncident();
    incident.acknowledge(ADMIN, OPENED.plusSeconds(60));
    incident.startReview(OPENED.plusSeconds(120));
    incident.resolve(ADMIN, "FOLLOWED_UP", OPENED.plusSeconds(180));

    assertThat(incident.getStatus()).isEqualTo(SafetyIncident.Status.RESOLVED);
    assertThat(incident.getOpenedAt()).isEqualTo(OPENED);
    assertThat(incident.getAcknowledgedAt()).isEqualTo(OPENED.plusSeconds(60));
    assertThat(incident.getReviewStartedAt()).isEqualTo(OPENED.plusSeconds(120));
    assertThat(incident.getResolvedAt()).isEqualTo(OPENED.plusSeconds(180));
  }

  @Test
  @DisplayName("TC-UNIT-ADM-003 a false positive can be resolved straight from OPEN")
  void forwardSkipIsAllowed() {
    SafetyIncident incident = newIncident();
    incident.resolve(ADMIN, "FALSE_POSITIVE", OPENED.plusSeconds(30));
    assertThat(incident.getStatus()).isEqualTo(SafetyIncident.Status.RESOLVED);
  }

  @Test
  @DisplayName("TC-UNIT-ADM-003 an incident never goes back")
  void goingBackIsRefused() {
    SafetyIncident reviewed = newIncident();
    reviewed.startReview(OPENED.plusSeconds(60));
    assertThatThrownBy(() -> reviewed.acknowledge(ADMIN, OPENED.plusSeconds(120)))
        .isInstanceOf(IllegalStateException.class);

    SafetyIncident resolved = newIncident();
    resolved.resolve(ADMIN, "FOLLOWED_UP", OPENED.plusSeconds(60));
    assertThatThrownBy(() -> resolved.startReview(OPENED.plusSeconds(120)))
        .isInstanceOf(IllegalStateException.class);
    assertThatThrownBy(() -> resolved.resolve(ADMIN, "AGAIN", OPENED.plusSeconds(180)))
        .isInstanceOf(IllegalStateException.class);
  }
}
