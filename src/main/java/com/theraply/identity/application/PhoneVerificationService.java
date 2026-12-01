package com.theraply.identity.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.identity.domain.OtpChallenge;
import com.theraply.identity.domain.OtpSender;
import com.theraply.identity.domain.User;
import com.theraply.identity.infra.IdentityProperties;
import com.theraply.identity.infra.OtpChallengeRepository;
import com.theraply.identity.infra.UserRepository;
import com.theraply.shared.error.NotFoundException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Phone verification by one-time code. Codes are six digits, stored hashed, expire, are limited to
 * {@link OtpChallenge#MAX_ATTEMPTS} attempts and cannot be re-requested within a cooldown (N8).
 */
@Service
public class PhoneVerificationService {

  private static final int CODE_DIGITS = 6;

  private final OtpChallengeRepository challenges;
  private final UserRepository users;
  private final OtpSender sender;
  private final PasswordEncoder encoder;
  private final IdentityProperties properties;
  private final SecurityCounters counters;
  private final AuditService audit;
  private final Clock clock;
  private final SecureRandom random = new SecureRandom();

  PhoneVerificationService(
      OtpChallengeRepository challenges,
      UserRepository users,
      OtpSender sender,
      PasswordEncoder encoder,
      IdentityProperties properties,
      SecurityCounters counters,
      AuditService audit,
      Clock clock) {
    this.challenges = challenges;
    this.users = users;
    this.sender = sender;
    this.encoder = encoder;
    this.counters = counters;
    this.properties = properties;
    this.audit = audit;
    this.clock = clock;
  }

  /**
   * Sends a code to the user's phone number. The response never says whether one was actually sent
   * beyond a generic acknowledgement, and the code is never returned.
   */
  @Transactional
  public void requestCode(UUID userId) {
    Instant now = clock.instant();
    User user = users.findById(userId).orElseThrow(NotFoundException::new);
    String destination = user.getPhoneNumber();
    if (destination == null || destination.isBlank()) {
      throw IdentityErrors.phoneNumberMissing();
    }

    challenges
        .findFirstByUserIdAndPurposeOrderByCreatedAtDesc(
            userId, OtpChallenge.Purpose.PHONE_VERIFICATION)
        .ifPresent(previous -> requireCooldownElapsed(previous, now));

    String code = newCode();
    challenges.save(
        new OtpChallenge(
            userId,
            OtpChallenge.Purpose.PHONE_VERIFICATION,
            destination,
            encoder.encode(code),
            now,
            now.plus(properties.otpTtl())));

    sender.send(destination, code, user.getLocale());
    audit.record(
        new AuditEntry("OTP_REQUESTED", "USER", userId.toString(), null, AuditOutcome.SUCCESS));
  }

  /** Verifies the code and marks the phone number verified. Wrong codes count against the limit. */
  @Transactional
  public void verifyCode(UUID userId, String code) {
    Instant now = clock.instant();
    OtpChallenge challenge =
        challenges
            .findFirstByUserIdAndPurposeOrderByCreatedAtDesc(
                userId, OtpChallenge.Purpose.PHONE_VERIFICATION)
            .orElseThrow(IdentityErrors::otpInvalid);

    if (!challenge.isUsable(now)) {
      auditVerification(userId, AuditOutcome.DENIED);
      throw IdentityErrors.otpInvalid();
    }
    if (!encoder.matches(code, challenge.getCodeHash())) {
      // Committed separately: this method ends by throwing, which would roll the attempt back and
      // make the limit unenforceable.
      counters.recordFailedOtpAttempt(challenge.getId());
      auditVerification(userId, AuditOutcome.DENIED);
      throw IdentityErrors.otpInvalid();
    }

    challenge.consume(now);
    users.findById(userId).orElseThrow(NotFoundException::new).markPhoneVerified(now);
    auditVerification(userId, AuditOutcome.SUCCESS);
  }

  private void requireCooldownElapsed(OtpChallenge previous, Instant now) {
    Duration cooldown = properties.otpResendCooldown();
    Instant nextAllowed = previous.getCreatedAt().plus(cooldown);
    if (nextAllowed.isAfter(now)) {
      throw IdentityErrors.otpResendTooSoon(Duration.between(now, nextAllowed).toSeconds() + 1);
    }
  }

  private void auditVerification(UUID userId, AuditOutcome outcome) {
    audit.record(new AuditEntry("PHONE_VERIFICATION", "USER", userId.toString(), null, outcome));
  }

  private String newCode() {
    int bound = (int) Math.pow(10, CODE_DIGITS);
    return String.format("%0" + CODE_DIGITS + "d", random.nextInt(bound));
  }
}
