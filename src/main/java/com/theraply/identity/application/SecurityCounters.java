package com.theraply.identity.application;

import com.theraply.identity.infra.OtpChallengeRepository;
import com.theraply.identity.infra.RefreshTokenRepository;
import com.theraply.identity.infra.UserRepository;
import java.time.Clock;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Security state that must survive the exception thrown right after it.
 *
 * <p>A failed sign-in, a burned OTP attempt and the revocation triggered by refresh-token reuse all
 * happen on paths that end in an exception. Written in the caller's transaction they would be
 * rolled back, so lockout, attempt limits and theft response would silently never take effect. Each
 * method therefore commits in its own transaction ({@code REQUIRES_NEW}).
 *
 * <p>A separate bean is required: a self-invocation would bypass the transaction proxy.
 */
@Service
public class SecurityCounters {

  private final UserRepository users;
  private final OtpChallengeRepository challenges;
  private final RefreshTokenRepository refreshTokens;
  private final Clock clock;

  SecurityCounters(
      UserRepository users,
      OtpChallengeRepository challenges,
      RefreshTokenRepository refreshTokens,
      Clock clock) {
    this.users = users;
    this.challenges = challenges;
    this.refreshTokens = refreshTokens;
    this.clock = clock;
  }

  /** Increments the failure counter and locks the account when the threshold is reached (N8). */
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public boolean recordFailedLogin(UUID userId) {
    return users
        .findById(userId)
        .map(
            user -> {
              user.recordFailedLogin(clock.instant());
              users.save(user);
              return user.isLocked(clock.instant());
            })
        .orElse(false);
  }

  /** Burns one attempt of an OTP challenge. */
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void recordFailedOtpAttempt(UUID challengeId) {
    challenges
        .findById(challengeId)
        .ifPresent(
            challenge -> {
              challenge.recordFailedAttempt();
              challenges.save(challenge);
            });
  }

  /** Revokes a whole refresh-token family after reuse was detected (ADR-0004). */
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public int revokeRefreshTokenFamily(UUID familyId) {
    return refreshTokens.revokeFamily(familyId, clock.instant());
  }

  /** Marks a challenge consumed; used on the success path, where the caller also commits. */
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void consumeOtpChallenge(UUID challengeId) {
    challenges.findById(challengeId).ifPresent(challenge -> challenge.consume(clock.instant()));
  }
}
