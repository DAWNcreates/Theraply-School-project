package com.theraply.identity.infra;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * @param minimumAge eligibility threshold (N10), TODO(legal-review)
 * @param refreshTokenTtl lifetime of a refresh token (one login session)
 * @param otpTtl lifetime of a one-time code
 * @param otpResendCooldown minimum delay between two code requests for the same user
 * @param termsVersion version of the terms document currently in force
 * @param privacyVersion version of the privacy document currently in force
 */
@ConfigurationProperties("theraply.identity")
public record IdentityProperties(
    int minimumAge,
    Duration refreshTokenTtl,
    Duration otpTtl,
    Duration otpResendCooldown,
    String termsVersion,
    String privacyVersion) {

  public IdentityProperties {
    minimumAge = minimumAge <= 0 ? 18 : minimumAge;
    refreshTokenTtl = refreshTokenTtl == null ? Duration.ofDays(30) : refreshTokenTtl;
    otpTtl = otpTtl == null ? Duration.ofMinutes(10) : otpTtl;
    otpResendCooldown = otpResendCooldown == null ? Duration.ofSeconds(60) : otpResendCooldown;
    termsVersion = termsVersion == null || termsVersion.isBlank() ? "2026-01-terms" : termsVersion;
    privacyVersion =
        privacyVersion == null || privacyVersion.isBlank() ? "2026-01-privacy" : privacyVersion;
  }
}
