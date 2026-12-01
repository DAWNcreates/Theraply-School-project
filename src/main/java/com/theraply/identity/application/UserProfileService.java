package com.theraply.identity.application;

import com.theraply.identity.NotificationChannel;
import com.theraply.identity.domain.NotificationPreference;
import com.theraply.identity.domain.User;
import com.theraply.identity.infra.NotificationPreferenceRepository;
import com.theraply.identity.infra.UserRepository;
import com.theraply.shared.error.NotFoundException;
import java.time.Clock;
import java.time.ZoneId;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The authenticated user's own account and notification preferences. */
@Service
public class UserProfileService {

  /** A change to one's own account. Null fields are left untouched. */
  public record ProfileUpdate(Locale locale, ZoneId timeZone, String country, String phoneNumber) {

    /** The phone number is personal data. */
    @Override
    public String toString() {
      return "ProfileUpdate[locale=" + locale + ", timeZone=" + timeZone + "]";
    }
  }

  public record PreferenceUpdate(String type, NotificationChannel channel, boolean enabled) {}

  private final UserRepository users;
  private final NotificationPreferenceRepository preferences;
  private final Clock clock;

  UserProfileService(
      UserRepository users, NotificationPreferenceRepository preferences, Clock clock) {
    this.users = users;
    this.preferences = preferences;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public User require(UUID userId) {
    return users.findById(userId).orElseThrow(NotFoundException::new);
  }

  @Transactional
  public User updateProfile(UUID userId, ProfileUpdate update) {
    User user = require(userId);
    user.updateProfile(update.locale(), update.timeZone(), update.country(), clock.instant());
    if (update.phoneNumber() != null && !update.phoneNumber().equals(user.getPhoneNumber())) {
      // A new number is unverified until an OTP challenge succeeds.
      user.setPhoneNumber(update.phoneNumber(), clock.instant());
    }
    return user;
  }

  @Transactional(readOnly = true)
  public List<NotificationPreference> preferences(UUID userId) {
    return preferences.findByUserId(userId);
  }

  /**
   * Applies preference changes. IN_APP cannot be switched off: it is the channel safety escalations
   * use, and section 5.13 requires those to bypass mute settings.
   */
  @Transactional
  public List<NotificationPreference> updatePreferences(
      UUID userId, List<PreferenceUpdate> updates) {
    for (PreferenceUpdate update : updates) {
      boolean enabled = update.channel() == NotificationChannel.IN_APP || update.enabled();
      preferences
          .findByUserIdAndTypeAndChannel(userId, update.type(), update.channel())
          .ifPresentOrElse(
              existing -> existing.setEnabled(enabled),
              () ->
                  preferences.save(
                      new NotificationPreference(
                          userId, update.type(), update.channel(), enabled)));
    }
    return preferences.findByUserId(userId);
  }
}
