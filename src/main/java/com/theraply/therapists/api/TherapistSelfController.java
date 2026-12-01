package com.theraply.therapists.api;

import com.theraply.shared.security.CurrentUser;
import com.theraply.therapists.api.TherapistDtos.CredentialDto;
import com.theraply.therapists.api.TherapistDtos.OwnProfileResponse;
import com.theraply.therapists.api.TherapistDtos.UpdateAvailabilityRequest;
import com.theraply.therapists.api.TherapistDtos.UpdateCredentialsRequest;
import com.theraply.therapists.api.TherapistDtos.UpdatePresentationRequest;
import com.theraply.therapists.api.TherapistDtos.UpdateSessionTypesRequest;
import com.theraply.therapists.application.TherapistProfileService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * A therapist's own profile. Therapists only, and always the one in the token, so there is no id to
 * tamper with (N1).
 */
@RestController
@RequestMapping("/api/v1/therapists/me")
@PreAuthorize("hasRole('THERAPIST')")
@Tag(name = "Therapist profile")
class TherapistSelfController {

  private final TherapistProfileService profiles;

  TherapistSelfController(TherapistProfileService profiles) {
    this.profiles = profiles;
  }

  @GetMapping("/profile")
  @Operation(summary = "My profile, including licence data and verification status")
  OwnProfileResponse profile() {
    return OwnProfileResponse.of(profiles.profileOf(currentTherapistId(), "New therapist"));
  }

  @PutMapping("/profile")
  @Operation(summary = "Update how I am presented to patients")
  OwnProfileResponse updatePresentation(@Valid @RequestBody UpdatePresentationRequest request) {
    return OwnProfileResponse.of(
        profiles.updatePresentation(
            currentTherapistId(),
            new TherapistProfileService.PresentationUpdate(
                request.displayName(),
                request.bio(),
                request.photoRef(),
                request.yearsExperience(),
                request.gender(),
                request.specializations(),
                request.approaches(),
                request.languages(),
                request.clientPopulations())));
  }

  @PutMapping("/credentials")
  @Operation(
      summary = "Update licence and credentials",
      description =
          "Changing these sends a verified profile back to PENDING and reopens verification.")
  OwnProfileResponse updateCredentials(@Valid @RequestBody UpdateCredentialsRequest request) {
    List<TherapistProfileService.CredentialInput> credentials =
        (request.credentials() == null ? List.<CredentialDto>of() : request.credentials())
            .stream()
                .map(
                    dto ->
                        new TherapistProfileService.CredentialInput(
                            dto.title(), dto.institution(), dto.year()))
                .toList();

    return OwnProfileResponse.of(
        profiles.updateCredentials(
            currentTherapistId(),
            new TherapistProfileService.CredentialsUpdate(
                request.licenseNumber(),
                request.licenseAuthority(),
                request.licenseExpiresAt(),
                credentials)));
  }

  @PutMapping("/session-types")
  @Operation(summary = "Replace what I offer and what it costs")
  OwnProfileResponse updateSessionTypes(@Valid @RequestBody UpdateSessionTypesRequest request) {
    List<TherapistProfileService.SessionTypeInput> inputs =
        request.sessionTypes().stream()
            .map(
                dto ->
                    new TherapistProfileService.SessionTypeInput(
                        dto.format(), dto.durationMinutes(), dto.priceMinor(), dto.currency()))
            .toList();
    return OwnProfileResponse.of(profiles.replaceSessionTypes(currentTherapistId(), inputs));
  }

  /**
   * Whether this therapist is open to new patients — a profile fact, not a calendar one. The
   * scheduling module owns {@code /therapists/me/availability} (section 5.6), which is about when
   * they work.
   */
  @PutMapping("/accepting-patients")
  @Operation(summary = "Say whether I am taking new patients")
  OwnProfileResponse updateAcceptingPatients(
      @Valid @RequestBody UpdateAvailabilityRequest request) {
    return OwnProfileResponse.of(
        profiles.setAvailabilityForNewPatients(
            currentTherapistId(), request.acceptingNewPatients(), request.maxActivePatients()));
  }

  private static UUID currentTherapistId() {
    return CurrentUser.require().id();
  }
}
