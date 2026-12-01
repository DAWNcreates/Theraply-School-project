package com.theraply.notifications;

import com.theraply.identity.NotificationChannel;
import java.util.Set;

/**
 * What a notification is about (section 5.13).
 *
 * <p>The code is the stable string stored on the row and used as the preference key, so renaming a
 * constant would silently reset everyone's preferences — hence the explicit code rather than {@code
 * name()}.
 *
 * @param defaultChannels where this type goes when the user has expressed no preference
 */
public enum NotificationType {
  /** Patient and therapist: a session is coming up. */
  SESSION_REMINDER(
      "SESSION_REMINDER", Set.of(NotificationChannel.IN_APP, NotificationChannel.EMAIL)),
  /** An appointment was booked, moved, confirmed or cancelled. */
  APPOINTMENT_CHANGED(
      "APPOINTMENT_CHANGED", Set.of(NotificationChannel.IN_APP, NotificationChannel.EMAIL)),
  /** The other party wrote something. */
  NEW_MESSAGE("NEW_MESSAGE", Set.of(NotificationChannel.IN_APP, NotificationChannel.PUSH)),
  /** A therapist was matched with, or chosen by, a patient. */
  CARE_RELATIONSHIP_STARTED(
      "CARE_RELATIONSHIP_STARTED", Set.of(NotificationChannel.IN_APP, NotificationChannel.EMAIL)),
  /**
   * Safety escalation. Always delivered in-app whatever the user muted, per the escalation policy —
   * the policy itself is {@code TODO(clinical-review)} and Phase 9's work.
   */
  SAFETY_ESCALATION("SAFETY_ESCALATION", Set.of(NotificationChannel.IN_APP)),
  /** A moderator reviewed a report about this person and issued a warning. */
  MODERATION_NOTICE(
      "MODERATION_NOTICE", Set.of(NotificationChannel.IN_APP, NotificationChannel.EMAIL));

  private final String code;
  private final Set<NotificationChannel> defaultChannels;

  NotificationType(String code, Set<NotificationChannel> defaultChannels) {
    this.code = code;
    this.defaultChannels = defaultChannels;
  }

  public String code() {
    return code;
  }

  public Set<NotificationChannel> defaultChannels() {
    return defaultChannels;
  }

  /**
   * Whether this type ignores mute settings on the in-app channel. Only safety does, and only
   * in-app: it is the one message a person must not be able to silence by accident.
   */
  public boolean bypassesMuting() {
    return this == SAFETY_ESCALATION;
  }
}
