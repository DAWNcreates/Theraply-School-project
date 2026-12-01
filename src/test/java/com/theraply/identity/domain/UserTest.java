package com.theraply.identity.domain;

import static org.assertj.core.api.Assertions.assertThat;

import com.theraply.identity.UserStatus;
import com.theraply.shared.security.Role;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Locale;
import org.junit.jupiter.api.Test;

/** Lockout, activation and normalisation rules, without a database. */
class UserTest {

  private static final Instant NOW = Instant.parse("2026-03-02T10:00:00Z");

  private static User patient() {
    return User.register(
        "Alice@Example.Test",
        "hash",
        Role.PATIENT,
        Locale.FRENCH,
        ZoneId.of("Europe/Paris"),
        "FR",
        LocalDate.of(1990, 1, 1),
        NOW);
  }

  @Test
  void emailIsNormalisedButTheTypedFormIsKept() {
    User user = patient();

    assertThat(user.getEmail()).isEqualTo("Alice@Example.Test");
    assertThat(user.getEmailNormalized()).isEqualTo("alice@example.test");
    assertThat(User.normalizeEmail("  MiXeD@Case.TEST  ")).isEqualTo("mixed@case.test");
  }

  @Test
  void aNewAccountStartsPendingAndRecordsAgeVerification() {
    User user = patient();

    assertThat(user.getStatus()).isEqualTo(UserStatus.PENDING);
    assertThat(user.getAgeVerifiedAt()).isEqualTo(NOW);
  }

  @Test
  void consentsActivateAPatientButNotATherapist() {
    User patient = patient();
    User therapist =
        User.register(
            "t@example.test",
            "hash",
            Role.THERAPIST,
            Locale.ENGLISH,
            ZoneId.of("UTC"),
            "FR",
            LocalDate.of(1980, 1, 1),
            NOW);

    patient.activateAfterConsents(NOW);
    therapist.activateAfterConsents(NOW);

    assertThat(patient.getStatus()).isEqualTo(UserStatus.ACTIVE);
    assertThat(therapist.getStatus()).isEqualTo(UserStatus.PENDING);
  }

  @Test
  void adminVerificationActivatesATherapist() {
    User therapist =
        User.register(
            "t@example.test",
            "hash",
            Role.THERAPIST,
            Locale.ENGLISH,
            ZoneId.of("UTC"),
            "FR",
            LocalDate.of(1980, 1, 1),
            NOW);

    therapist.activate(NOW);

    assertThat(therapist.getStatus()).isEqualTo(UserStatus.ACTIVE);
  }

  @Test
  void suspensionBlocksSignInAndReactivationRestoresIt() {
    User user = patient();
    user.activateAfterConsents(NOW);

    user.suspend(NOW);
    assertThat(user.getStatus().canSignIn()).isFalse();

    user.reactivate(NOW);
    assertThat(user.getStatus()).isEqualTo(UserStatus.ACTIVE);
  }

  @Test
  void pendingAndActiveAccountsMaySignIn() {
    assertThat(UserStatus.PENDING.canSignIn()).isTrue();
    assertThat(UserStatus.ACTIVE.canSignIn()).isTrue();
    assertThat(UserStatus.SUSPENDED.canSignIn()).isFalse();
    assertThat(UserStatus.DELETED.canSignIn()).isFalse();
  }

  @Test
  void theAccountLocksOnlyAfterTheThresholdIsReached() {
    User user = patient();

    for (int attempt = 0; attempt < User.MAX_FAILED_ATTEMPTS - 1; attempt++) {
      user.recordFailedLogin(NOW);
      assertThat(user.isLocked(NOW)).isFalse();
    }
    user.recordFailedLogin(NOW);

    assertThat(user.isLocked(NOW)).isTrue();
    assertThat(user.getFailedLoginAttempts()).isEqualTo(User.MAX_FAILED_ATTEMPTS);
  }

  @Test
  void theLockExpiresAndBacksOffExponentiallyUpToACap() {
    User user = patient();
    for (int attempt = 0; attempt < User.MAX_FAILED_ATTEMPTS; attempt++) {
      user.recordFailedLogin(NOW);
    }
    Instant firstLockEnd = user.getLockedUntil();
    assertThat(firstLockEnd).isEqualTo(NOW.plus(User.BASE_LOCK));
    assertThat(user.isLocked(firstLockEnd)).isFalse();

    user.recordFailedLogin(firstLockEnd);
    assertThat(user.getLockedUntil()).isEqualTo(firstLockEnd.plus(User.BASE_LOCK.multipliedBy(2)));

    for (int attempt = 0; attempt < 20; attempt++) {
      user.recordFailedLogin(NOW);
    }
    assertThat(Duration.between(NOW, user.getLockedUntil())).isLessThanOrEqualTo(User.MAX_LOCK);
  }

  @Test
  void aSuccessfulLoginClearsTheLockAndTheCounter() {
    User user = patient();
    for (int attempt = 0; attempt < User.MAX_FAILED_ATTEMPTS; attempt++) {
      user.recordFailedLogin(NOW);
    }

    user.recordSuccessfulLogin(NOW);

    assertThat(user.isLocked(NOW)).isFalse();
    assertThat(user.getLockedUntil()).isNull();
    assertThat(user.getFailedLoginAttempts()).isZero();
    assertThat(user.getLastLoginAt()).isEqualTo(NOW);
  }

  @Test
  void aNewPhoneNumberIsUnverified() {
    User user = patient();
    user.setPhoneNumber("+33123456789", NOW);
    user.markPhoneVerified(NOW);
    assertThat(user.getPhoneVerifiedAt()).isEqualTo(NOW);

    user.setPhoneNumber("+33987654321", NOW);

    assertThat(user.getPhoneVerifiedAt()).isNull();
  }

  @Test
  void profileUpdatesIgnoreNullFields() {
    User user = patient();

    user.updateProfile(null, null, null, NOW);

    assertThat(user.getLocale()).isEqualTo(Locale.FRENCH);
    assertThat(user.getTimeZone()).isEqualTo(ZoneId.of("Europe/Paris"));
    assertThat(user.getCountry()).isEqualTo("FR");
  }

  @Test
  void toStringNeverRevealsPersonalData() {
    User user = patient();
    user.setPhoneNumber("+33123456789", NOW);

    assertThat(user.toString())
        .doesNotContain("Alice")
        .doesNotContain("example.test")
        .doesNotContain("+33123456789")
        .doesNotContain("hash");
  }
}
