package com.theraply.identity.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.identity.UserStatus;
import com.theraply.identity.domain.User;
import com.theraply.identity.infra.RefreshTokenRepository;
import com.theraply.identity.infra.UserRepository;
import com.theraply.shared.error.NotFoundException;
import com.theraply.shared.security.Role;
import java.time.Clock;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Account administration (section 5.16): search, suspend, reactivate.
 *
 * <p>This is account metadata only. Nothing here reaches a message, a journal or a note —
 * administrators see those solely inside a moderation case, with a stated reason, audited.
 *
 * <p>Suspending revokes every refresh token at once, so the account cannot mint new access tokens.
 * An access token already issued stays valid until it expires (minutes, not hours); the paths where
 * that window matters — sending a message — check the account is still active.
 */
@Service
public class AdminUserService {

  private final UserRepository users;
  private final RefreshTokenRepository refreshTokens;
  private final AuditService audit;
  private final Clock clock;

  AdminUserService(
      UserRepository users, RefreshTokenRepository refreshTokens, AuditService audit, Clock clock) {
    this.users = users;
    this.refreshTokens = refreshTokens;
    this.audit = audit;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public Page<User> search(Role role, UserStatus status, String emailContains, Pageable pageable) {
    return users.search(role, status, emailPattern(emailContains), pageable);
  }

  /**
   * A never-null LIKE pattern over the normalised address. A null parameter reaches Postgres
   * untyped (as bytea) and the comparison fails, so "no filter" is a pattern that matches
   * everything. Wildcards typed by the administrator are escaped and match literally.
   */
  static String emailPattern(String emailContains) {
    if (emailContains == null || emailContains.isBlank()) {
      return "%";
    }
    String escaped =
        emailContains
            .strip()
            .toLowerCase(Locale.ROOT)
            .replace("!", "!!")
            .replace("%", "!%")
            .replace("_", "!_");
    return "%" + escaped + "%";
  }

  @Transactional(readOnly = true)
  public User require(UUID userId) {
    return users.findById(userId).orElseThrow(NotFoundException::new);
  }

  @Transactional
  public User suspend(UUID userId) {
    User user = require(userId);
    Instant now = clock.instant();
    user.suspend(now);
    refreshTokens.revokeAllForUser(userId, now);
    record("USER_SUSPENDED", userId);
    return users.save(user);
  }

  @Transactional
  public User reactivate(UUID userId) {
    User user = require(userId);
    user.reactivate(clock.instant());
    record("USER_REACTIVATED", userId);
    return users.save(user);
  }

  /**
   * Promotes a therapist's PENDING account to ACTIVE once their licence is verified (section 5.16).
   * A suspended account stays suspended: verification is not a way round moderation.
   */
  @Transactional
  public void activateVerifiedTherapist(UUID userId) {
    User user = require(userId);
    if (user.getRole() != com.theraply.shared.security.Role.THERAPIST
        || user.getStatus() != UserStatus.PENDING) {
      return;
    }
    user.activate(clock.instant());
    record("USER_ACTIVATED", userId);
    users.save(user);
  }

  private void record(String action, UUID userId) {
    audit.record(new AuditEntry(action, "USER", userId.toString(), null, AuditOutcome.SUCCESS));
  }
}
