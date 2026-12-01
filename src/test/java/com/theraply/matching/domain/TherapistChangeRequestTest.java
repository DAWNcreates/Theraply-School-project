package com.theraply.matching.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.theraply.matching.ChangeRequestStatus;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** The change-request state machine, and the privacy of the reason (section 5.5, step 6 of 6.1). */
class TherapistChangeRequestTest {

  private static final UUID PATIENT = UUID.randomUUID();
  private static final UUID RELATIONSHIP = UUID.randomUUID();
  private static final Instant NOW = Instant.parse("2026-03-01T10:00:00Z");
  private static final String PRIVATE_REASON = "I did not feel heard in our sessions.";

  private static TherapistChangeRequest open() {
    return new TherapistChangeRequest(PATIENT, RELATIONSHIP, PRIVATE_REASON, NOW);
  }

  @Test
  void aNewRequestIsOpenAndRemembersTheRelationshipItReplaces() {
    TherapistChangeRequest request = open();

    assertThat(request.getStatus()).isEqualTo(ChangeRequestStatus.OPEN);
    assertThat(request.getCurrentRelationshipId()).isEqualTo(RELATIONSHIP);
    assertThat(request.getResolvedAt()).isNull();
  }

  @Test
  void resolvingRecordsTheNewRelationship() {
    TherapistChangeRequest request = open();
    UUID newRelationship = UUID.randomUUID();

    request.resolve(newRelationship, NOW);

    assertThat(request.getStatus()).isEqualTo(ChangeRequestStatus.RESOLVED);
    assertThat(request.getNewRelationshipId()).isEqualTo(newRelationship);
    assertThat(request.getResolvedAt()).isEqualTo(NOW);
  }

  @Test
  void aSettledRequestCannotBeSettledAgain() {
    TherapistChangeRequest resolved = open();
    resolved.resolve(UUID.randomUUID(), NOW);
    assertThatThrownBy(() -> resolved.cancel(NOW)).isInstanceOf(IllegalStateException.class);

    TherapistChangeRequest cancelled = open();
    cancelled.cancel(NOW);
    assertThatThrownBy(() -> cancelled.resolve(UUID.randomUUID(), NOW))
        .isInstanceOf(IllegalStateException.class);
  }

  @Test
  void theReasonCanBeRevisedWhileOpenButNotAfterwards() {
    TherapistChangeRequest request = open();
    request.updateReason("Actually, the schedule never worked for me.");
    assertThat(request.getReason()).isEqualTo("Actually, the schedule never worked for me.");

    request.cancel(NOW);
    assertThatThrownBy(() -> request.updateReason("later"))
        .isInstanceOf(IllegalStateException.class);
  }

  /**
   * N7. The reason is the most sensitive thing in this aggregate and the easiest to leak, because
   * an entity ends up in a log line or an exception message sooner or later.
   */
  @Test
  void theReasonNeverAppearsInToString() {
    assertThat(open().toString())
        .doesNotContain(PRIVATE_REASON)
        .contains(PATIENT.toString())
        .contains("OPEN");
  }
}
