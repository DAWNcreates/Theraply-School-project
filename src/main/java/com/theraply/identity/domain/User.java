package com.theraply.identity.domain;

import com.theraply.identity.UserStatus;
import com.theraply.shared.privacy.Sensitive;
import com.theraply.shared.security.Role;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Locale;
import java.util.UUID;

/**
 * An account. Holds credentials and contact details, so its {@code toString()} is redacted (N7).
 *
 * <p>Lockout is part of the aggregate: repeated failures push {@code lockedUntil} forward with an
 * exponential backoff, and any success clears the counter (N8).
 */
@Entity
@Table(name = "users")
@Sensitive
public class User {

  /** Failures tolerated before the account locks. */
  static final int MAX_FAILED_ATTEMPTS = 5;

  /** Lock duration doubles per extra failure, up to this cap. */
  static final Duration BASE_LOCK = Duration.ofMinutes(1);

  static final Duration MAX_LOCK = Duration.ofMinutes(60);

  @Id private UUID id;

  /** As typed by the user, for display and email delivery. */
  @Column(nullable = false)
  private String email;

  /** Lower-cased and trimmed; the unique key. */
  @Column(name = "email_normalized", nullable = false)
  private String emailNormalized;

  /** Null for accounts created through social sign-in only. */
  @Column(name = "password_hash")
  private String passwordHash;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private Role role;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private UserStatus status;

  @Column(nullable = false)
  private String locale;

  @Column(name = "time_zone", nullable = false)
  private String timeZone;

  @Column(nullable = false)
  private String country;

  @Column(name = "phone_number")
  private String phoneNumber;

  @Column(name = "phone_verified_at")
  private Instant phoneVerifiedAt;

  @Column(name = "date_of_birth")
  private LocalDate dateOfBirth;

  @Column(name = "age_verified_at")
  private Instant ageVerifiedAt;

  @Column(name = "failed_login_attempts", nullable = false)
  private int failedLoginAttempts;

  @Column(name = "locked_until")
  private Instant lockedUntil;

  @Column(name = "last_login_at")
  private Instant lastLoginAt;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected User() {}

  private User(
      UUID id,
      String email,
      String passwordHash,
      Role role,
      UserStatus status,
      Locale locale,
      ZoneId timeZone,
      String country,
      LocalDate dateOfBirth,
      Instant now) {
    this.id = id;
    this.email = email;
    this.emailNormalized = normalizeEmail(email);
    this.passwordHash = passwordHash;
    this.role = role;
    this.status = status;
    this.locale = locale.toLanguageTag();
    this.timeZone = timeZone.getId();
    this.country = country;
    this.dateOfBirth = dateOfBirth;
    this.ageVerifiedAt = dateOfBirth == null ? null : now;
    this.createdAt = now;
    this.updatedAt = now;
  }

  public static User register(
      String email,
      String passwordHash,
      Role role,
      Locale locale,
      ZoneId timeZone,
      String country,
      LocalDate dateOfBirth,
      Instant now) {
    return new User(
        UUID.randomUUID(),
        email,
        passwordHash,
        role,
        UserStatus.PENDING,
        locale,
        timeZone,
        country,
        dateOfBirth,
        now);
  }

  /** Canonical form used for the unique index and for lookups. */
  public static String normalizeEmail(String email) {
    return email.trim().toLowerCase(Locale.ROOT);
  }

  // --- lifecycle ---

  /**
   * Called once the required consents are in place. Patients become ACTIVE immediately; therapists
   * stay PENDING until an admin verifies them (section 5.16).
   */
  public void activateAfterConsents(Instant now) {
    if (status == UserStatus.PENDING && role != Role.THERAPIST) {
      status = UserStatus.ACTIVE;
      touch(now);
    }
  }

  /** Used by admin verification (Phase 2) to promote a therapist once their licence is checked. */
  public void activate(Instant now) {
    if (status == UserStatus.PENDING) {
      status = UserStatus.ACTIVE;
      touch(now);
    }
  }

  public void suspend(Instant now) {
    status = UserStatus.SUSPENDED;
    touch(now);
  }

  /**
   * Erasure by anonymisation (N12): every identifier is replaced or cleared, and the account is
   * left DELETED so it can never be signed in to or reactivated.
   *
   * <p>The row survives because other modules' records point at it — an invoice that must be kept,
   * an appointment the therapist also attended, an append-only audit entry. What is removed is
   * everything that says who this was.
   */
  public void anonymise(String placeholderEmail, String unusablePasswordHash, Instant now) {
    this.email = placeholderEmail;
    this.emailNormalized = normalizeEmail(placeholderEmail);
    this.passwordHash = unusablePasswordHash;
    this.phoneNumber = null;
    this.phoneVerifiedAt = null;
    this.dateOfBirth = null;
    // ZZ is the ISO 3166 user-assigned code the platform reads as "not stated"; the column is
    // required, and a country on its own identifies nobody.
    this.country = "ZZ";
    this.status = UserStatus.DELETED;
    this.lockedUntil = null;
    this.failedLoginAttempts = 0;
    this.lastLoginAt = null;
    touch(now);
  }

  public void reactivate(Instant now) {
    if (status == UserStatus.SUSPENDED) {
      status = UserStatus.ACTIVE;
      touch(now);
    }
  }

  // --- authentication ---

  public boolean isLocked(Instant now) {
    return lockedUntil != null && lockedUntil.isAfter(now);
  }

  /** Records a failed sign-in and locks the account once the threshold is passed. */
  public void recordFailedLogin(Instant now) {
    failedLoginAttempts++;
    if (failedLoginAttempts >= MAX_FAILED_ATTEMPTS) {
      int over = failedLoginAttempts - MAX_FAILED_ATTEMPTS;
      Duration lock = BASE_LOCK.multipliedBy(1L << Math.min(over, 6));
      lockedUntil = now.plus(lock.compareTo(MAX_LOCK) > 0 ? MAX_LOCK : lock);
    }
    touch(now);
  }

  public void recordSuccessfulLogin(Instant now) {
    failedLoginAttempts = 0;
    lockedUntil = null;
    lastLoginAt = now;
    touch(now);
  }

  public void changePassword(String newPasswordHash, Instant now) {
    this.passwordHash = newPasswordHash;
    touch(now);
  }

  // --- profile ---

  public void updateProfile(Locale locale, ZoneId timeZone, String country, Instant now) {
    if (locale != null) {
      this.locale = locale.toLanguageTag();
    }
    if (timeZone != null) {
      this.timeZone = timeZone.getId();
    }
    if (country != null) {
      this.country = country;
    }
    touch(now);
  }

  /** Stores an unverified phone number; verification happens through an OTP challenge. */
  public void setPhoneNumber(String phoneNumber, Instant now) {
    this.phoneNumber = phoneNumber;
    this.phoneVerifiedAt = null;
    touch(now);
  }

  public void markPhoneVerified(Instant now) {
    this.phoneVerifiedAt = now;
    touch(now);
  }

  private void touch(Instant now) {
    this.updatedAt = now;
  }

  // --- accessors ---

  public UUID getId() {
    return id;
  }

  public String getEmail() {
    return email;
  }

  public String getEmailNormalized() {
    return emailNormalized;
  }

  public String getPasswordHash() {
    return passwordHash;
  }

  public Role getRole() {
    return role;
  }

  public UserStatus getStatus() {
    return status;
  }

  public Locale getLocale() {
    return Locale.forLanguageTag(locale);
  }

  public ZoneId getTimeZone() {
    return ZoneId.of(timeZone);
  }

  public String getCountry() {
    return country;
  }

  public String getPhoneNumber() {
    return phoneNumber;
  }

  public Instant getPhoneVerifiedAt() {
    return phoneVerifiedAt;
  }

  public LocalDate getDateOfBirth() {
    return dateOfBirth;
  }

  public Instant getAgeVerifiedAt() {
    return ageVerifiedAt;
  }

  public Instant getLockedUntil() {
    return lockedUntil;
  }

  public int getFailedLoginAttempts() {
    return failedLoginAttempts;
  }

  public Instant getLastLoginAt() {
    return lastLoginAt;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  /** Identifiers only: never the email, phone number or password hash (N7). */
  @Override
  public String toString() {
    return "User[id=" + id + ", role=" + role + ", status=" + status + "]";
  }
}
