package com.theraply.care.api;

import com.theraply.care.SharingScope;
import com.theraply.care.api.CareDtos.EndRelationshipRequest;
import com.theraply.care.api.CareDtos.MyCareResponse;
import com.theraply.care.api.CareDtos.RelationshipResponse;
import com.theraply.care.api.CareDtos.StartRelationshipRequest;
import com.theraply.care.api.CareDtos.UpdateScopesRequest;
import com.theraply.care.application.CareRelationshipService;
import com.theraply.care.domain.CareRelationship;
import com.theraply.shared.security.AuthenticatedUser;
import com.theraply.shared.security.CurrentUser;
import com.theraply.shared.security.Role;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Care relationships (section 5.4).
 *
 * <p>Starting one and changing what is shared are the patient's decisions alone, so those endpoints
 * are patients only. Ending is open to both parties — a therapist has to be able to conclude or
 * hand over a course of treatment — and the relationship id is always checked against the caller,
 * with a 404 rather than a 403 when it does not belong to them.
 */
@RestController
@RequestMapping("/api/v1/care")
@Tag(name = "Care relationships")
class CareController {

  private final CareRelationshipService care;

  CareController(CareRelationshipService care) {
    this.care = care;
  }

  @PostMapping("/relationships")
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("hasRole('PATIENT')")
  @Operation(
      summary = "Choose a therapist",
      description =
          "Creates the single active relationship for this patient. Returns 409 if they already "
              + "have a therapist: switching goes through a change request.")
  RelationshipResponse start(@Valid @RequestBody StartRelationshipRequest request) {
    Set<SharingScope> scopes =
        request.scopes() == null ? care.defaultScopes() : Set.copyOf(request.scopes());
    return RelationshipResponse.of(
        care.start(CurrentUser.require().id(), request.therapistId(), scopes));
  }

  @GetMapping("/relationships/me")
  @PreAuthorize("hasAnyRole('PATIENT','THERAPIST')")
  @Operation(
      summary = "My care relationships",
      description =
          "A patient sees their current therapist and their history; a therapist sees the patients "
              + "they are currently treating.")
  MyCareResponse mine() {
    AuthenticatedUser user = CurrentUser.require();
    if (user.role() == Role.THERAPIST) {
      List<RelationshipResponse> caseload =
          care.caseloadOf(user.id()).stream().map(RelationshipResponse::of).toList();
      // A therapist's "active" is their caseload, not a single relationship.
      return new MyCareResponse(null, caseload, Set.of(), Set.of());
    }

    List<CareRelationship> history = care.historyOf(user.id());
    RelationshipResponse active =
        history.stream()
            .filter(CareRelationship::isActive)
            .findFirst()
            .map(RelationshipResponse::of)
            .orElse(null);
    return new MyCareResponse(
        active,
        history.stream().map(RelationshipResponse::of).toList(),
        Set.of(SharingScope.values()),
        care.defaultScopes());
  }

  @PutMapping("/relationships/{relationshipId}/scopes")
  @PreAuthorize("hasRole('PATIENT')")
  @Operation(
      summary = "Change what I share",
      description = "Takes effect immediately; every change is audited.")
  RelationshipResponse updateScopes(
      @PathVariable UUID relationshipId, @Valid @RequestBody UpdateScopesRequest request) {
    return RelationshipResponse.of(
        care.replaceScopes(relationshipId, CurrentUser.require().id(), request.scopes()));
  }

  @PostMapping("/relationships/{relationshipId}/end")
  @PreAuthorize("hasAnyRole('PATIENT','THERAPIST')")
  @Operation(
      summary = "End the relationship",
      description =
          "The therapist's access to this patient's data stops at once. The patient keeps their "
              + "own goals, journal and progress.")
  RelationshipResponse end(
      @PathVariable UUID relationshipId,
      @Valid @RequestBody(required = false) EndRelationshipRequest request) {
    String reasonCode = request == null ? null : request.reasonCode();
    return RelationshipResponse.of(
        care.end(relationshipId, CurrentUser.require().id(), reasonCode));
  }
}
