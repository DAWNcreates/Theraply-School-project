package com.theraply.admin.domain;

import static com.theraply.therapists.VerificationStatus.EXPIRED;
import static com.theraply.therapists.VerificationStatus.IN_REVIEW;
import static com.theraply.therapists.VerificationStatus.PENDING;
import static com.theraply.therapists.VerificationStatus.REJECTED;
import static com.theraply.therapists.VerificationStatus.SUSPENDED;
import static com.theraply.therapists.VerificationStatus.VERIFIED;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.theraply.therapists.VerificationStatus;
import io.qameta.allure.TmsLink;
import java.time.Instant;
import java.time.LocalDate;
import java.util.EnumSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Verification case state machine (TC-UNIT-ADM-002). */
@TmsLink("TC-UNIT-ADM-002")
@DisplayName("TC-UNIT-ADM-002 Therapist verification case transitions")
class VerificationCaseTest {

  private static final Instant NOW = Instant.parse("2026-10-18T09:00:00Z");
  private static final UUID REVIEWER = UUID.randomUUID();

  private static final Map<VerificationStatus, Set<VerificationStatus>> EXPECTED =
      Map.of(
          PENDING, EnumSet.of(IN_REVIEW, REJECTED, VERIFIED),
          IN_REVIEW, EnumSet.of(VERIFIED, REJECTED, PENDING),
          VERIFIED, EnumSet.of(EXPIRED, SUSPENDED, PENDING),
          REJECTED, EnumSet.of(PENDING),
          EXPIRED, EnumSet.of(PENDING, IN_REVIEW),
          SUSPENDED, EnumSet.of(PENDING, IN_REVIEW, VERIFIED));

  private static VerificationCase newCase() {
    return new VerificationCase(UUID.randomUUID(), LocalDate.parse("2027-10-18"), NOW);
  }

  @Test
  @DisplayName("TC-UNIT-ADM-002 every pair of statuses matches the transition table")
  void everyPairMatchesTheTable() {
    for (VerificationStatus from : VerificationStatus.values()) {
      for (VerificationStatus to : VerificationStatus.values()) {
        assertThat(from.canTransitionTo(to))
            .as("%s → %s", from, to)
            .isEqualTo(EXPECTED.get(from).contains(to));
      }
    }
  }

  @Test
  @DisplayName("TC-UNIT-ADM-002 review then approval records the decision")
  void reviewThenApprove() {
    VerificationCase verification = newCase();
    assertThat(verification.getStatus()).isEqualTo(PENDING);

    verification.startReview(REVIEWER, NOW.plusSeconds(60));
    verification.approve(REVIEWER, "documents vérifiés", NOW.plusSeconds(120));

    assertThat(verification.getStatus()).isEqualTo(VERIFIED);
    assertThat(verification.getReviewerId()).isEqualTo(REVIEWER);
    assertThat(verification.getDecidedAt()).isEqualTo(NOW.plusSeconds(120));
  }

  @Test
  @DisplayName("TC-UNIT-ADM-002 a rejected case cannot be approved or suspended")
  void rejectedIsFinalUntilResubmitted() {
    VerificationCase verification = newCase();
    verification.reject(REVIEWER, "LICENCE_UNREADABLE", null, NOW);

    assertThatThrownBy(() -> verification.approve(REVIEWER, null, NOW))
        .isInstanceOf(IllegalStateException.class);
    assertThatThrownBy(() -> verification.suspend(REVIEWER, "ABUSE", NOW))
        .isInstanceOf(IllegalStateException.class);
    assertThat(verification.getStatus()).isEqualTo(REJECTED);
  }

  @Test
  @DisplayName("TC-UNIT-ADM-002 a decided case can no longer be amended")
  void decidedCaseCannotBeAmended() {
    VerificationCase verification = newCase();
    verification.approve(REVIEWER, null, NOW);

    assertThatThrownBy(() -> verification.updateLicenceExpiry(LocalDate.parse("2030-01-01"), NOW))
        .isInstanceOf(IllegalStateException.class);
  }
}
