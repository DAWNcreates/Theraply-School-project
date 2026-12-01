package com.theraply.identity.api;

import com.theraply.identity.ConsentType;
import com.theraply.identity.NotificationChannel;
import com.theraply.identity.UserStatus;
import com.theraply.identity.api.AuthDtos.OtpVerifyRequest;
import com.theraply.identity.application.ConsentService;
import com.theraply.identity.application.PhoneVerificationService;
import com.theraply.identity.application.UserProfileService;
import com.theraply.identity.domain.Consent;
import com.theraply.identity.domain.NotificationPreference;
import com.theraply.identity.domain.User;
import com.theraply.shared.ratelimit.RateLimited;
import com.theraply.shared.security.CurrentUser;
import com.theraply.shared.security.Role;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The authenticated user's own account: profile, consents, preferences, phone verification.
 *
 * <p>Every operation acts on the principal from the token, never on an id from the path or body, so
 * there is no IDOR surface here (N1).
 */
@RestController
@RequestMapping("/api/v1/me")
@PreAuthorize("isAuthenticated()")
@Tag(name = "Current user")
class MeController {

  record MeResponse(
      UUID id,
      String email,
      Role role,
      UserStatus status,
      String locale,
      String timeZone,
      String country,
      String phoneNumber,
      boolean phoneVerified,
      LocalDate dateOfBirth,
      Instant lastLoginAt) {

    static MeResponse of(User user) {
      return new MeResponse(
          user.getId(),
          user.getEmail(),
          user.getRole(),
          user.getStatus(),
          user.getLocale().toLanguageTag(),
          user.getTimeZone().getId(),
          user.getCountry(),
          user.getPhoneNumber(),
          user.getPhoneVerifiedAt() != null,
          user.getDateOfBirth(),
          user.getLastLoginAt());
    }

    /** This carries the user's own personal data: never log it. */
    @Override
    public String toString() {
      return "MeResponse[id=" + id + ", role=" + role + "]";
    }
  }

  @Schema(
      description = "Only the fields present are changed. A new phone number becomes unverified.")
  record UpdateMeRequest(
      @Size(max = 35) String locale,
      @Size(max = 64) String timeZone,
      @Pattern(regexp = "[A-Za-z]{2}") String country,
      // E.164, so the number is unambiguous for the SMS gateway.
      @Schema(example = "+33123456789") @Pattern(regexp = "\\+[1-9]\\d{6,17}") String phoneNumber) {

    @Override
    public String toString() {
      return "UpdateMeRequest[]";
    }
  }

  record ConsentResponse(
      ConsentType type, String version, Instant grantedAt, Instant withdrawnAt, boolean active) {

    static ConsentResponse of(Consent consent) {
      return new ConsentResponse(
          consent.getType(),
          consent.getVersion(),
          consent.getGrantedAt(),
          consent.getWithdrawnAt(),
          consent.isActive());
    }
  }

  record GrantConsentRequest(@NotNull ConsentType type) {}

  record PreferenceDto(
      @NotNull String type, @NotNull NotificationChannel channel, boolean enabled) {

    static PreferenceDto of(NotificationPreference preference) {
      return new PreferenceDto(
          preference.getType(), preference.getChannel(), preference.isEnabled());
    }
  }

  record UpdatePreferencesRequest(@NotNull List<@Valid PreferenceDto> preferences) {}

  private final UserProfileService profiles;
  private final ConsentService consents;
  private final PhoneVerificationService phoneVerification;

  MeController(
      UserProfileService profiles,
      ConsentService consents,
      PhoneVerificationService phoneVerification) {
    this.profiles = profiles;
    this.consents = consents;
    this.phoneVerification = phoneVerification;
  }

  @GetMapping
  @Operation(summary = "Read my account")
  MeResponse me() {
    return MeResponse.of(profiles.require(currentUserId()));
  }

  @PatchMapping
  @Operation(summary = "Update my locale, time zone, country or phone number")
  MeResponse updateMe(@Valid @RequestBody UpdateMeRequest request) {
    return MeResponse.of(
        profiles.updateProfile(
            currentUserId(),
            new UserProfileService.ProfileUpdate(
                request.locale() == null ? null : Locale.forLanguageTag(request.locale()),
                request.timeZone() == null ? null : ZoneId.of(request.timeZone()),
                request.country() == null ? null : request.country().toUpperCase(Locale.ROOT),
                request.phoneNumber())));
  }

  @GetMapping("/consents")
  @Operation(summary = "My consent history")
  List<ConsentResponse> consents() {
    return consents.history(currentUserId()).stream().map(ConsentResponse::of).toList();
  }

  @PostMapping("/consents")
  @Operation(summary = "Grant a consent")
  ConsentResponse grantConsent(@Valid @RequestBody GrantConsentRequest request) {
    return ConsentResponse.of(consents.grant(currentUserId(), request.type()));
  }

  @DeleteMapping("/consents/{type}")
  @Operation(summary = "Withdraw a consent; required consents cannot be withdrawn")
  ResponseEntity<Void> withdrawConsent(@PathVariable ConsentType type) {
    consents.withdraw(currentUserId(), type);
    return ResponseEntity.noContent().build();
  }

  @GetMapping("/preferences")
  @Operation(summary = "My notification preferences")
  List<PreferenceDto> preferences() {
    return profiles.preferences(currentUserId()).stream().map(PreferenceDto::of).toList();
  }

  @PutMapping("/preferences")
  @Operation(summary = "Update notification preferences; in-app delivery cannot be disabled")
  List<PreferenceDto> updatePreferences(@Valid @RequestBody UpdatePreferencesRequest request) {
    List<UserProfileService.PreferenceUpdate> updates =
        request.preferences().stream()
            .map(p -> new UserProfileService.PreferenceUpdate(p.type(), p.channel(), p.enabled()))
            .toList();
    return profiles.updatePreferences(currentUserId(), updates).stream()
        .map(PreferenceDto::of)
        .toList();
  }

  @PostMapping("/phone/otp/request")
  @RateLimited(value = "otp", scope = RateLimited.Scope.USER)
  @Operation(summary = "Send a verification code to my phone number")
  ResponseEntity<Void> requestOtp() {
    phoneVerification.requestCode(currentUserId());
    return ResponseEntity.accepted().build();
  }

  @PostMapping("/phone/otp/verify")
  @RateLimited(value = "otp-verify", scope = RateLimited.Scope.USER)
  @Operation(summary = "Verify my phone number with the code")
  ResponseEntity<Void> verifyOtp(@Valid @RequestBody OtpVerifyRequest request) {
    phoneVerification.verifyCode(currentUserId(), request.code());
    return ResponseEntity.noContent().build();
  }

  private static UUID currentUserId() {
    return CurrentUser.require().id();
  }
}
