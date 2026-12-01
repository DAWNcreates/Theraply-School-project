package com.theraply.identity.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.identity.domain.RefreshToken;
import com.theraply.identity.domain.User;
import com.theraply.identity.infra.IdentityProperties;
import com.theraply.identity.infra.RefreshTokenRepository;
import com.theraply.identity.infra.UserRepository;
import com.theraply.identity.infra.jwt.AccessTokenIssuer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Issues and rotates tokens (ADR-0004).
 *
 * <p>Refresh tokens are random 256-bit values returned to the client once and stored only as
 * SHA-256 hashes. A hash is enough because the token has full entropy, so no password-style KDF is
 * needed. Every refresh rotates the token inside its family; presenting a token that was already
 * used or revoked means the token leaked, so the whole family is revoked immediately.
 */
@Service
public class TokenService {

  private static final Logger log = LoggerFactory.getLogger(TokenService.class);

  /** Access token plus the refresh token in clear: this is the only time the latter exists. */
  public record TokenPair(String accessToken, Instant accessTokenExpiresAt, String refreshToken) {

    /** Both values are credentials. */
    @Override
    public String toString() {
      return "TokenPair[accessTokenExpiresAt=" + accessTokenExpiresAt + "]";
    }
  }

  private final AccessTokenIssuer accessTokens;
  private final RefreshTokenRepository refreshTokens;
  private final UserRepository users;
  private final IdentityProperties properties;
  private final SecurityCounters counters;
  private final AuditService audit;
  private final Clock clock;
  private final SecureRandom random = new SecureRandom();

  TokenService(
      AccessTokenIssuer accessTokens,
      RefreshTokenRepository refreshTokens,
      UserRepository users,
      IdentityProperties properties,
      SecurityCounters counters,
      AuditService audit,
      Clock clock) {
    this.accessTokens = accessTokens;
    this.refreshTokens = refreshTokens;
    this.users = users;
    this.properties = properties;
    this.counters = counters;
    this.audit = audit;
    this.clock = clock;
  }

  /** Starts a new token family (a new sign-in). */
  @Transactional
  public TokenPair issueForNewSession(User user) {
    return issue(user, UUID.randomUUID());
  }

  /**
   * Exchanges a refresh token for a new pair.
   *
   * @throws com.theraply.shared.error.ApiException when the token is unknown, expired, already used
   *     or revoked. Reuse revokes the entire family.
   */
  @Transactional
  public TokenPair refresh(String presentedToken) {
    Instant now = clock.instant();
    RefreshToken stored =
        refreshTokens
            .findByTokenHash(hash(presentedToken))
            .orElseThrow(IdentityErrors::invalidRefreshToken);

    if (!stored.isUsable(now)) {
      // Used or revoked token presented again: assume theft and kill the family. The revocation
      // commits in its own transaction because this method ends by throwing.
      int revoked = counters.revokeRefreshTokenFamily(stored.getFamilyId());
      log.warn(
          "Refresh token reuse detected, family revoked userId={} family={} revoked={}",
          stored.getUserId(),
          stored.getFamilyId(),
          revoked);
      audit.record(
          new AuditEntry(
              "REFRESH_TOKEN_REUSE_DETECTED",
              "REFRESH_TOKEN_FAMILY",
              stored.getFamilyId().toString(),
              null,
              AuditOutcome.DENIED));
      throw IdentityErrors.invalidRefreshToken();
    }

    User user =
        users
            .findById(stored.getUserId())
            .filter(u -> u.getStatus().canSignIn())
            .orElseThrow(IdentityErrors::invalidRefreshToken);

    stored.markUsed(now);
    return issue(user, stored.getFamilyId());
  }

  /** Ends one session. Unknown tokens are ignored so logout never reveals whether one existed. */
  @Transactional
  public void logout(String presentedToken) {
    Instant now = clock.instant();
    Optional<RefreshToken> stored = refreshTokens.findByTokenHash(hash(presentedToken));
    stored.ifPresent(token -> refreshTokens.revokeFamily(token.getFamilyId(), now));
  }

  /** Ends every session of a user (password change, suspension, erasure). */
  @Transactional
  public int logoutEverywhere(UUID userId) {
    return refreshTokens.revokeAllForUser(userId, clock.instant());
  }

  private TokenPair issue(User user, UUID familyId) {
    Instant now = clock.instant();
    AccessTokenIssuer.IssuedToken access = accessTokens.issue(user.getId(), user.getRole());

    String refreshValue = newRefreshValue();
    refreshTokens.save(
        new RefreshToken(
            user.getId(),
            familyId,
            hash(refreshValue),
            now,
            now.plus(properties.refreshTokenTtl())));

    return new TokenPair(access.value(), access.expiresAt(), refreshValue);
  }

  private String newRefreshValue() {
    byte[] raw = new byte[32];
    random.nextBytes(raw);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
  }

  /** SHA-256 of the token value; the clear token never reaches the database. */
  private static String hash(String token) {
    try {
      MessageDigest digest = MessageDigest.getInstance("SHA-256");
      return HexFormat.of().formatHex(digest.digest(token.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }
}
