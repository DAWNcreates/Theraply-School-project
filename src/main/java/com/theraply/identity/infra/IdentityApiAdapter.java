package com.theraply.identity.infra;

import com.theraply.identity.ConsentType;
import com.theraply.identity.IdentityApi;
import com.theraply.identity.NotificationChannel;
import com.theraply.identity.UserAccount;
import com.theraply.identity.UserStatus;
import com.theraply.identity.application.AdminUserService;
import com.theraply.identity.domain.NotificationPreference;
import com.theraply.identity.domain.User;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Serves the identity module's public API to other modules. */
@Service
class IdentityApiAdapter implements IdentityApi {

  private final UserRepository users;
  private final ConsentRepository consents;
  private final NotificationPreferenceRepository preferences;
  private final AdminUserService adminUsers;

  IdentityApiAdapter(
      UserRepository users,
      ConsentRepository consents,
      NotificationPreferenceRepository preferences,
      AdminUserService adminUsers) {
    this.users = users;
    this.consents = consents;
    this.preferences = preferences;
    this.adminUsers = adminUsers;
  }

  @Override
  public void suspendAccount(UUID userId) {
    adminUsers.suspend(userId);
  }

  @Override
  public void activateVerifiedTherapist(UUID userId) {
    adminUsers.activateVerifiedTherapist(userId);
  }

  @Override
  @Transactional(readOnly = true)
  public Optional<UserAccount> findAccount(UUID userId) {
    return users.findById(userId).map(IdentityApiAdapter::toAccount);
  }

  @Override
  @Transactional(readOnly = true)
  public boolean hasActiveConsent(UUID userId, ConsentType type) {
    return consents.existsByUserIdAndTypeAndWithdrawnAtIsNull(userId, type);
  }

  @Override
  @Transactional(readOnly = true)
  public boolean isActive(UUID userId) {
    return users.findById(userId).map(u -> u.getStatus() == UserStatus.ACTIVE).orElse(false);
  }

  @Override
  @Transactional(readOnly = true)
  public boolean isNotificationEnabled(UUID userId, String type, NotificationChannel channel) {
    // IN_APP cannot be switched off: safety escalations are delivered on it and must reach the
    // user whatever else they have muted (section 5.13).
    if (channel == NotificationChannel.IN_APP) {
      return true;
    }
    return preferences
        .findByUserIdAndTypeAndChannel(userId, type, channel)
        .map(NotificationPreference::isEnabled)
        // No preference recorded means the user has never expressed one, which is not the same as
        // refusing: they still hear about their own appointments.
        .orElse(true);
  }

  private static UserAccount toAccount(User user) {
    return new UserAccount(
        user.getId(),
        user.getRole(),
        user.getStatus(),
        user.getLocale(),
        user.getTimeZone(),
        user.getCountry());
  }
}
