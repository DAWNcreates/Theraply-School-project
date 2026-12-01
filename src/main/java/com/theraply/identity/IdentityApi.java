package com.theraply.identity;

import java.util.Optional;
import java.util.UUID;

/** What other modules may ask the identity module. Everything else stays internal. */
public interface IdentityApi {

  Optional<UserAccount> findAccount(UUID userId);

  /** True when the user has an active (granted, not withdrawn) consent of this type (N4, N11). */
  boolean hasActiveConsent(UUID userId, ConsentType type);

  /** True when the account exists and is ACTIVE. */
  boolean isActive(UUID userId);

  /**
   * Whether the user wants notifications of {@code type} on {@code channel}.
   *
   * <p>Absence of a preference means yes: a user who has never touched their settings still gets
   * told about their appointments. IN_APP is always true — safety escalations use it and it cannot
   * be muted (section 5.13).
   *
   * @param type a notification type code owned by the notifications module
   */
  boolean isNotificationEnabled(UUID userId, String type, NotificationChannel channel);

  /**
   * Suspends an account as the outcome of a moderation case (section 5.16). Revokes every refresh
   * token; audited by the identity module.
   */
  void suspendAccount(UUID userId);

  /**
   * Activates a therapist's account once their licence has been verified. No-op for any account
   * that is not a PENDING therapist, so a suspended account is never reinstated this way.
   */
  void activateVerifiedTherapist(UUID userId);
}
