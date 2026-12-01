package com.theraply.identity.api;

import com.theraply.identity.ConsentType;
import com.theraply.identity.domain.ExternalIdentity;
import com.theraply.shared.error.NotFoundException;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Past;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Locale;
import java.util.Set;

/** Request and response bodies for authentication. Never echo credentials back (N7). */
final class AuthDtos {

  private AuthDtos() {}

  /** Roles a caller may register as; ADMIN is excluded by construction. */
  enum RegistrableRole {
    PATIENT,
    THERAPIST
  }

  @Schema(description = "Account registration. Terms and privacy consent are mandatory.")
  record RegisterRequest(
      @NotBlank @Email @Size(max = 254) String email,
      // Length is the primary strength control; no composition rules (they push users to patterns).
      @NotBlank @Size(min = 12, max = 200) String password,
      @NotNull RegistrableRole role,
      @Schema(example = "en", description = "BCP-47 language tag") @NotBlank @Size(max = 35)
          String locale,
      @Schema(example = "Europe/Paris", description = "IANA time zone") @NotBlank @Size(max = 64)
          String timeZone,
      @Schema(example = "FR", description = "ISO 3166-1 alpha-2")
          @NotBlank
          @Pattern(regexp = "[A-Za-z]{2}")
          String country,
      @NotNull @Past LocalDate dateOfBirth,
      @Schema(description = "Must contain at least TERMS and PRIVACY") @NotEmpty
          Set<ConsentType> acceptedConsents) {

    @Override
    public String toString() {
      return "RegisterRequest[role=" + role + "]";
    }
  }

  record LoginRequest(
      @NotBlank @Email @Size(max = 254) String email, @NotBlank @Size(max = 200) String password) {

    @Override
    public String toString() {
      return "LoginRequest[]";
    }
  }

  @Schema(description = "Sign-in with a provider ID token. In demo, use 'fake|<subject>|<email>'.")
  record OAuthLoginRequest(
      @NotBlank @Size(max = 4096) String idToken,
      @Size(max = 35) String locale,
      @Size(max = 64) String timeZone,
      @Pattern(regexp = "[A-Za-z]{2}") String country) {

    @Override
    public String toString() {
      return "OAuthLoginRequest[]";
    }
  }

  record RefreshRequest(@NotBlank @Size(max = 200) String refreshToken) {

    @Override
    public String toString() {
      return "RefreshRequest[]";
    }
  }

  @Schema(description = "Newly issued tokens. The refresh token is shown only once.")
  record TokenResponse(
      String accessToken, String refreshToken, String tokenType, Instant accessTokenExpiresAt) {

    static TokenResponse of(com.theraply.identity.application.TokenService.TokenPair pair) {
      return new TokenResponse(
          pair.accessToken(), pair.refreshToken(), "Bearer", pair.accessTokenExpiresAt());
    }

    @Override
    public String toString() {
      return "TokenResponse[accessTokenExpiresAt=" + accessTokenExpiresAt + "]";
    }
  }

  record OtpVerifyRequest(@NotBlank @Pattern(regexp = "\\d{6}") String code) {

    @Override
    public String toString() {
      return "OtpVerifyRequest[]";
    }
  }

  /** Maps the public path segment to the provider enum; an unknown provider is a 404. */
  static ExternalIdentity.Provider provider(String value) {
    return switch (value.toLowerCase(Locale.ROOT)) {
      case "google" -> ExternalIdentity.Provider.GOOGLE;
      case "apple" -> ExternalIdentity.Provider.APPLE;
      default -> throw new NotFoundException();
    };
  }
}
