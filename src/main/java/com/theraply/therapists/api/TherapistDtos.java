package com.theraply.therapists.api;

import com.theraply.shared.vocabulary.Vocabularies.Approach;
import com.theraply.shared.vocabulary.Vocabularies.Concern;
import com.theraply.shared.vocabulary.Vocabularies.Gender;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import com.theraply.therapists.VerificationStatus;
import com.theraply.therapists.domain.SessionType;
import com.theraply.therapists.domain.TherapistCredential;
import com.theraply.therapists.domain.TherapistProfile;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/** Request and response bodies for therapist profiles. */
final class TherapistDtos {

  private TherapistDtos() {}

  record CredentialDto(
      @NotBlank @Size(max = 200) String title,
      @Size(max = 200) String institution,
      @Min(1900) @Max(2100) Integer year) {

    static CredentialDto of(TherapistCredential credential) {
      return new CredentialDto(
          credential.getTitle(), credential.getInstitution(), credential.getYear());
    }
  }

  record SessionTypeDto(
      @NotNull SessionFormat format,
      @Min(5) @Max(480) int durationMinutes,
      @PositiveOrZero long priceMinor,
      @NotBlank @Size(min = 3, max = 3) String currency) {

    static SessionTypeDto of(SessionType type) {
      return new SessionTypeDto(
          type.getFormat(), type.getDurationMinutes(), type.getPriceMinor(), type.getCurrency());
    }
  }

  /** What a patient may see. Deliberately without the licence number or verification internals. */
  @Schema(description = "A therapist as shown to patients.")
  record PublicProfileResponse(
      UUID therapistId,
      String displayName,
      String photoRef,
      String bio,
      Set<Concern> specializations,
      Set<Approach> approaches,
      Set<String> languages,
      Set<String> clientPopulations,
      Gender gender,
      Integer yearsExperience,
      List<CredentialDto> credentials,
      List<SessionTypeDto> sessionTypes,
      boolean acceptingNewPatients,
      BigDecimal aggregateRating,
      int reviewCount) {

    static PublicProfileResponse of(TherapistProfile profile) {
      return new PublicProfileResponse(
          profile.getUserId(),
          profile.getDisplayName(),
          profile.getPhotoRef(),
          profile.getBio(),
          profile.getSpecializations(),
          profile.getApproaches(),
          profile.getLanguages(),
          profile.getClientPopulations(),
          profile.getGender(),
          profile.getYearsExperience(),
          profile.getCredentials().stream().map(CredentialDto::of).toList(),
          profile.getSessionTypes().stream().map(SessionTypeDto::of).toList(),
          profile.isAcceptingNewPatients(),
          profile.getAggregateRating(),
          profile.getReviewCount());
    }
  }

  /** What the therapist sees of their own profile: the public view plus licence and status. */
  @Schema(
      description = "A therapist's own profile, including licence data and verification status.")
  record OwnProfileResponse(
      PublicProfileResponse profile,
      String licenseNumber,
      String licenseAuthority,
      LocalDate licenseExpiresAt,
      VerificationStatus verificationStatus,
      Integer maxActivePatients) {

    static OwnProfileResponse of(TherapistProfile profile) {
      return new OwnProfileResponse(
          PublicProfileResponse.of(profile),
          profile.getLicenseNumber(),
          profile.getLicenseAuthority(),
          profile.getLicenseExpiresAt(),
          profile.getVerificationStatus(),
          profile.getMaxActivePatients());
    }

    /** Contains the licence number (N7). */
    @Override
    public String toString() {
      return "OwnProfileResponse[verificationStatus=" + verificationStatus + "]";
    }
  }

  record UpdatePresentationRequest(
      @NotBlank @Size(max = 120) String displayName,
      @Size(max = 5000) String bio,
      @Size(max = 500) String photoRef,
      @Min(0) @Max(80) Integer yearsExperience,
      Gender gender,
      Set<Concern> specializations,
      Set<Approach> approaches,
      @Size(max = 10) Set<@Size(max = 35) String> languages,
      @Size(max = 20) Set<@Size(max = 100) String> clientPopulations) {}

  record UpdateCredentialsRequest(
      @Size(max = 100) String licenseNumber,
      @Size(max = 200) String licenseAuthority,
      LocalDate licenseExpiresAt,
      @Size(max = 20) List<@Valid CredentialDto> credentials) {

    /** Contains the licence number (N7). */
    @Override
    public String toString() {
      return "UpdateCredentialsRequest[]";
    }
  }

  record UpdateSessionTypesRequest(
      @NotNull @Size(max = 10) List<@Valid SessionTypeDto> sessionTypes) {}

  record UpdateAvailabilityRequest(
      boolean acceptingNewPatients, @Min(1) Integer maxActivePatients) {}
}
