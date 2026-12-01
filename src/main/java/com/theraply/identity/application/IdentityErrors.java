package com.theraply.identity.application;

import com.theraply.shared.error.ApiException;
import java.util.Map;
import org.springframework.http.HttpStatus;

/**
 * Failures specific to identity. Authentication failures are deliberately indistinguishable from
 * one another: wrong password, unknown address and disabled account all produce {@code
 * invalid-credentials}, so the API never confirms whether an address is registered (N7).
 */
public final class IdentityErrors {

  private IdentityErrors() {}

  public static ApiException invalidCredentials() {
    return new Unauthorized("invalid-credentials");
  }

  public static ApiException accountLocked() {
    return new Unauthorized("account-locked");
  }

  public static ApiException invalidRefreshToken() {
    return new Unauthorized("invalid-refresh-token");
  }

  public static ApiException emailAlreadyRegistered() {
    // 409, but the message never says which address; registration is rate-limited (N8).
    return new Conflict("email-already-registered");
  }

  public static ApiException underMinimumAge(int minimumAge) {
    return new UnprocessableContent("under-minimum-age", Map.of("minimumAge", minimumAge));
  }

  public static ApiException consentRequired(String consentType) {
    return new UnprocessableContent("consent-required", Map.of("consentType", consentType));
  }

  public static ApiException consentNotWithdrawable(String consentType) {
    return new UnprocessableContent("consent-not-withdrawable", Map.of("consentType", consentType));
  }

  public static ApiException otpInvalid() {
    return new UnprocessableContent("otp-invalid", Map.of());
  }

  public static ApiException otpResendTooSoon(long retryAfterSeconds) {
    return new UnprocessableContent(
        "otp-resend-too-soon", Map.of("retryAfterSeconds", retryAfterSeconds));
  }

  public static ApiException phoneNumberMissing() {
    return new UnprocessableContent("phone-number-missing", Map.of());
  }

  public static ApiException externalTokenInvalid() {
    return new Unauthorized("external-token-invalid");
  }

  private static final class Unauthorized extends ApiException {

    private static final long serialVersionUID = 1L;

    private Unauthorized(String code) {
      super(HttpStatus.UNAUTHORIZED, code, Map.of());
    }
  }

  private static final class Conflict extends ApiException {

    private static final long serialVersionUID = 1L;

    private Conflict(String code) {
      super(HttpStatus.CONFLICT, code, Map.of());
    }
  }

  private static final class UnprocessableContent extends ApiException {

    private static final long serialVersionUID = 1L;

    private UnprocessableContent(String code, Map<String, Object> properties) {
      super(HttpStatus.UNPROCESSABLE_CONTENT, code, properties);
    }
  }
}
