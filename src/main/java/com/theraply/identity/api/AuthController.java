package com.theraply.identity.api;

import com.theraply.identity.api.AuthDtos.LoginRequest;
import com.theraply.identity.api.AuthDtos.OAuthLoginRequest;
import com.theraply.identity.api.AuthDtos.RefreshRequest;
import com.theraply.identity.api.AuthDtos.RegisterRequest;
import com.theraply.identity.api.AuthDtos.TokenResponse;
import com.theraply.identity.application.AuthenticationService;
import com.theraply.identity.application.RegistrationService;
import com.theraply.identity.application.TokenService;
import com.theraply.identity.domain.User;
import com.theraply.shared.error.BusinessRuleException;
import com.theraply.shared.ratelimit.RateLimited;
import com.theraply.shared.security.PublicEndpoint;
import com.theraply.shared.security.Role;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.DateTimeException;
import java.time.ZoneId;
import java.util.Locale;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Registration and sign-in. Every endpoint here is public by necessity and rate-limited by client
 * IP (N8); responses never reveal whether an address is registered.
 */
@RestController
@RequestMapping("/api/v1/auth")
@Tag(name = "Authentication")
class AuthController {

  private final RegistrationService registration;
  private final AuthenticationService authentication;
  private final TokenService tokens;

  AuthController(
      RegistrationService registration, AuthenticationService authentication, TokenService tokens) {
    this.registration = registration;
    this.authentication = authentication;
    this.tokens = tokens;
  }

  @PostMapping("/register")
  @PublicEndpoint("Account creation")
  @RateLimited("auth")
  @Operation(summary = "Create an account and sign in")
  ResponseEntity<TokenResponse> register(@Valid @RequestBody RegisterRequest request) {
    User user =
        registration.register(
            new RegistrationService.RegistrationCommand(
                request.email(),
                request.password(),
                Role.valueOf(request.role().name()),
                Locale.forLanguageTag(request.locale()),
                zone(request.timeZone()),
                request.country().toUpperCase(Locale.ROOT),
                request.dateOfBirth(),
                Set.copyOf(request.acceptedConsents())));
    // Signing in right after registration keeps the client from holding the password.
    TokenService.TokenPair pair = tokens.issueForNewSession(user);
    return ResponseEntity.status(HttpStatus.CREATED).body(TokenResponse.of(pair));
  }

  @PostMapping("/login")
  @PublicEndpoint("Sign-in")
  @RateLimited("auth")
  @Operation(summary = "Sign in with email and password")
  TokenResponse login(@Valid @RequestBody LoginRequest request) {
    return TokenResponse.of(authentication.login(request.email(), request.password()));
  }

  @PostMapping("/oauth/{provider}")
  @PublicEndpoint("Social sign-in")
  @RateLimited("auth")
  @Operation(summary = "Sign in with a Google or Apple ID token")
  TokenResponse oauthLogin(
      @PathVariable String provider, @Valid @RequestBody OAuthLoginRequest request) {
    return TokenResponse.of(
        authentication.loginWithProvider(
            AuthDtos.provider(provider),
            request.idToken(),
            request.locale() == null ? null : Locale.forLanguageTag(request.locale()),
            request.timeZone() == null ? null : zone(request.timeZone()),
            request.country() == null ? null : request.country().toUpperCase(Locale.ROOT)));
  }

  @PostMapping("/refresh")
  @PublicEndpoint("Token rotation; the refresh token is the credential")
  @RateLimited("auth")
  @Operation(summary = "Exchange a refresh token for a new pair")
  TokenResponse refresh(@Valid @RequestBody RefreshRequest request) {
    return TokenResponse.of(tokens.refresh(request.refreshToken()));
  }

  @PostMapping("/logout")
  @PublicEndpoint("Ends a session; unknown tokens are accepted silently")
  @RateLimited("auth")
  @Operation(summary = "Revoke the refresh token family of this session")
  ResponseEntity<Void> logout(@Valid @RequestBody RefreshRequest request) {
    tokens.logout(request.refreshToken());
    return ResponseEntity.noContent().build();
  }

  /** Turns an unknown zone id into a 422 rather than a 500. */
  private static ZoneId zone(String value) {
    try {
      return ZoneId.of(value);
    } catch (DateTimeException e) {
      throw new BusinessRuleException("invalid-time-zone");
    }
  }
}
