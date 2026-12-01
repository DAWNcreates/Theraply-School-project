package com.theraply.care.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.theraply.care.RelationshipStatus;
import com.theraply.care.SharingScope;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** The access rules of a care relationship, without a database in the way. */
class CareRelationshipTest {

  private static final UUID PATIENT = UUID.randomUUID();
  private static final UUID THERAPIST = UUID.randomUUID();
  private static final Instant NOW = Instant.parse("2026-03-01T10:00:00Z");

  private static CareRelationship relationship(SharingScope... granted) {
    return new CareRelationship(PATIENT, THERAPIST, Set.of(granted), NOW);
  }

  @Test
  void onlyGrantedScopesAreAllowed() {
    CareRelationship relationship = relationship(SharingScope.INTAKE, SharingScope.GOALS);

    assertThat(relationship.allows(SharingScope.INTAKE)).isTrue();
    assertThat(relationship.allows(SharingScope.GOALS)).isTrue();
    assertThat(relationship.allows(SharingScope.MOOD)).isFalse();
    assertThat(relationship.grantedScopes())
        .containsExactlyInAnyOrder(SharingScope.INTAKE, SharingScope.GOALS);
  }

  @Test
  void aScopeThatWasNeverGrantedIsRecordedAsRefusedRatherThanLeftUnanswered() {
    // Every scope is answered, so adding a scope later cannot silently inherit a "yes".
    CareRelationship relationship = relationship(SharingScope.INTAKE);

    for (SharingScope scope : SharingScope.values()) {
      assertThat(relationship.allows(scope)).isEqualTo(scope == SharingScope.INTAKE);
    }
  }

  @Test
  void replacingScopesRevokesWhatIsNoLongerListed() {
    CareRelationship relationship = relationship(SharingScope.INTAKE, SharingScope.MOOD);

    Set<SharingScope> revoked = relationship.replaceScopes(Set.of(SharingScope.INTAKE), NOW);

    assertThat(revoked).containsExactly(SharingScope.MOOD);
    assertThat(relationship.allows(SharingScope.MOOD)).isFalse();
    assertThat(relationship.allows(SharingScope.INTAKE)).isTrue();
  }

  @Test
  void endingRevokesEveryScopeAtOnceEvenThoughTheGrantsRemainRecorded() {
    CareRelationship relationship = relationship(SharingScope.values());

    relationship.end(PATIENT, "PATIENT_CHOICE", NOW);

    assertThat(relationship.getStatus()).isEqualTo(RelationshipStatus.ENDED);
    for (SharingScope scope : SharingScope.values()) {
      assertThat(relationship.allows(scope)).as("%s after ending", scope).isFalse();
    }
    // The grants are still on record, which is what an audit of "what could they see?" needs.
    assertThat(relationship.grantedScopes()).hasSize(SharingScope.values().length);
  }

  @Test
  void aRelationshipCannotBeEndedTwice() {
    CareRelationship relationship = relationship(SharingScope.INTAKE);
    relationship.end(PATIENT, "PATIENT_CHOICE", NOW);

    assertThatThrownBy(() -> relationship.end(PATIENT, "PATIENT_CHOICE", NOW))
        .isInstanceOf(IllegalStateException.class);
  }

  @Test
  void endingRecordsWhoDidItAndWhy() {
    CareRelationship relationship = relationship(SharingScope.INTAKE);

    relationship.end(THERAPIST, "TREATMENT_COMPLETE", NOW);

    assertThat(relationship.getEndedBy()).isEqualTo(THERAPIST);
    assertThat(relationship.getEndReasonCode()).isEqualTo("TREATMENT_COMPLETE");
    assertThat(relationship.getEndedAt()).isEqualTo(NOW);
  }

  @Test
  void onlyTheTwoPartiesAreInvolved() {
    CareRelationship relationship = relationship(SharingScope.INTAKE);

    assertThat(relationship.involves(PATIENT)).isTrue();
    assertThat(relationship.involves(THERAPIST)).isTrue();
    assertThat(relationship.involves(UUID.randomUUID())).isFalse();
  }

  @Test
  void theOnlyTransitionOutOfActiveIsEnded() {
    assertThat(RelationshipStatus.ACTIVE.canTransitionTo(RelationshipStatus.ENDED)).isTrue();
    assertThat(RelationshipStatus.ENDED.canTransitionTo(RelationshipStatus.ACTIVE)).isFalse();
    assertThat(RelationshipStatus.ACTIVE.grantsAccess()).isTrue();
    assertThat(RelationshipStatus.ENDED.grantsAccess()).isFalse();
  }
}
