package com.theraply.care.api;

import com.theraply.care.RelationshipStatus;
import com.theraply.care.SharingScope;
import com.theraply.care.domain.CareRelationship;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;

/** Request and response bodies for care relationships. */
final class CareDtos {

  private CareDtos() {}

  @Schema(
      description =
          "Start working with a therapist. The scopes are the patient's explicit confirmation of "
              + "what they agree to share; anything omitted is recorded as refused.")
  record StartRelationshipRequest(@NotNull UUID therapistId, Set<SharingScope> scopes) {}

  @Schema(description = "Replace what is shared with this therapist. Omitted scopes are revoked.")
  record UpdateScopesRequest(@NotNull Set<SharingScope> scopes) {}

  @Schema(
      description =
          "End the relationship. The reason is a stable code for reporting, not free text: "
              + "a patient's own account of why they left is private and belongs on a change "
              + "request.")
  record EndRelationshipRequest(
      @Size(max = 40) @Pattern(regexp = "[A-Z_]{0,40}", message = "must be an uppercase code")
          String reasonCode) {}

  @Schema(description = "A care relationship as either party sees it.")
  record RelationshipResponse(
      UUID relationshipId,
      UUID patientId,
      UUID therapistId,
      RelationshipStatus status,
      Set<SharingScope> grantedScopes,
      Instant startedAt,
      Instant endedAt,
      String endReasonCode) {

    static RelationshipResponse of(CareRelationship relationship) {
      return new RelationshipResponse(
          relationship.getId(),
          relationship.getPatientId(),
          relationship.getTherapistId(),
          relationship.getStatus(),
          relationship.grantedScopes(),
          relationship.getStartedAt(),
          relationship.getEndedAt(),
          relationship.getEndReasonCode());
    }
  }

  @Schema(description = "Everything the caller needs to render their care page.")
  record MyCareResponse(
      RelationshipResponse active,
      java.util.List<RelationshipResponse> history,
      Set<SharingScope> availableScopes,
      Set<SharingScope> defaultScopes) {}
}
