package com.theraply.identity.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.identity.UserRegistered;
import com.theraply.identity.domain.ExternalIdentity;
import com.theraply.identity.domain.IdentityTokenVerifier;
import com.theraply.identity.domain.User;
import com.theraply.identity.infra.ExternalIdentityRepository;
import com.theraply.identity.infra.UserRepository;
import com.theraply.shared.security.Role;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.Locale;
import java.util.Optional;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Sign-in with a password or with a provider ID token.
 *
 * <p>Every failure returns the same {@code invalid-credentials} error so the API cannot be used to
 * discover which addresses are registered. A password is always verified, even for an unknown
 * address, so response time does not leak existence either.
 */
@Service
public class AuthenticationService {

  /**
   * Hash of a throwaway password, used to spend comparable time when the address is unknown. Its
   * plaintext is irrelevant: nothing ever authenticates against it.
   */
  private final String dummyHash;

  private final UserRepository users;
  private final ExternalIdentityRepository externalIdentities;
  private final IdentityTokenVerifier tokenVerifier;
  private final TokenService tokens;
  private final SecurityCounters counters;
  private final PasswordEncoder passwordEncoder;
  private final ApplicationEventPublisher events;
  private final AuditService audit;
  private final Clock clock;

  AuthenticationService(
      UserRepository users,
      ExternalIdentityRepository externalIdentities,
      IdentityTokenVerifier tokenVerifier,
      TokenService tokens,
      SecurityCounters counters,
      PasswordEncoder passwordEncoder,
      ApplicationEventPublisher events,
      AuditService audit,
      Clock clock) {
    this.users = users;
    this.externalIdentities = externalIdentities;
    this.tokenVerifier = tokenVerifier;
    this.tokens = tokens;
    this.counters = counters;
    this.passwordEncoder = passwordEncoder;
    this.events = events;
    this.audit = audit;
    this.clock = clock;
    this.dummyHash = passwordEncoder.encode("theraply-timing-equaliser");
  }

  @Transactional
  public TokenService.TokenPair login(String email, String password) {
    Instant now = clock.instant();
    Optional<User> found = users.findByEmailNormalized(User.normalizeEmail(email));

    if (found.isEmpty()) {
      passwordEncoder.matches(password, dummyHash);
      throw IdentityErrors.invalidCredentials();
    }
    User user = found.get();

    if (user.isLocked(now)) {
      auditLogin(user, AuditOutcome.DENIED, "USER_LOGIN_LOCKED");
      throw IdentityErrors.accountLocked();
    }
    if (user.getPasswordHash() == null
        || !passwordEncoder.matches(password, user.getPasswordHash())) {
      // Committed separately: this method ends by throwing, which would roll the counter back.
      boolean nowLocked = counters.recordFailedLogin(user.getId());
      auditLogin(user, AuditOutcome.DENIED, "USER_LOGIN_FAILED");
      throw nowLocked ? IdentityErrors.accountLocked() : IdentityErrors.invalidCredentials();
    }
    if (!user.getStatus().canSignIn()) {
      auditLogin(user, AuditOutcome.DENIED, "USER_LOGIN_DISABLED");
      throw IdentityErrors.invalidCredentials();
    }

    user.recordSuccessfulLogin(now);
    auditLogin(user, AuditOutcome.SUCCESS, "USER_LOGIN");
    return tokens.issueForNewSession(user);
  }

  /**
   * Signs in with a Google or Apple ID token, creating the account on first use. Such accounts have
   * no password and are patients; a therapist must register explicitly so the licence data is
   * collected.
   */
  @Transactional
  public TokenService.TokenPair loginWithProvider(
      ExternalIdentity.Provider provider,
      String idToken,
      Locale locale,
      ZoneId timeZone,
      String country) {
    Instant now = clock.instant();
    IdentityTokenVerifier.VerifiedIdentity verified =
        tokenVerifier.verify(provider, idToken).orElseThrow(IdentityErrors::externalTokenInvalid);

    User user =
        externalIdentities
            .findByProviderAndSubject(provider, verified.subject())
            .flatMap(link -> users.findById(link.getUserId()))
            .orElseGet(() -> linkOrCreate(verified, locale, timeZone, country, now));

    if (!user.getStatus().canSignIn()) {
      auditLogin(user, AuditOutcome.DENIED, "USER_LOGIN_DISABLED");
      throw IdentityErrors.invalidCredentials();
    }
    user.recordSuccessfulLogin(now);
    auditLogin(user, AuditOutcome.SUCCESS, "USER_LOGIN_EXTERNAL");
    return tokens.issueForNewSession(user);
  }

  /**
   * Links the provider identity to an existing account with the same verified address, or creates a
   * new one. Linking only happens when the provider asserts the address is verified, so a provider
   * account cannot be used to take over an address it does not own.
   */
  private User linkOrCreate(
      IdentityTokenVerifier.VerifiedIdentity verified,
      Locale locale,
      ZoneId timeZone,
      String country,
      Instant now) {
    Optional<User> existing =
        verified.emailVerified()
            ? users.findByEmailNormalized(User.normalizeEmail(verified.email()))
            : Optional.empty();

    User user =
        existing.orElseGet(
            () -> {
              // No password: this account signs in through the provider only. Date of birth is
              // unknown here, so the age check happens when onboarding collects it (Phase 2).
              User created =
                  User.register(
                      verified.email(),
                      null,
                      Role.PATIENT,
                      locale == null ? Locale.ENGLISH : locale,
                      timeZone == null ? ZoneId.of("UTC") : timeZone,
                      country == null ? "" : country,
                      null,
                      now);
              users.save(created);
              events.publishEvent(new UserRegistered(created.getId(), created.getRole(), now));
              return created;
            });

    externalIdentities.save(
        new ExternalIdentity(user.getId(), verified.provider(), verified.subject(), now));
    return user;
  }

  private void auditLogin(User user, AuditOutcome outcome, String action) {
    audit.record(
        new AuditEntry(
            action,
            "USER",
            user.getId().toString(),
            user.getRole() == Role.PATIENT ? user.getId() : null,
            outcome));
  }
}
