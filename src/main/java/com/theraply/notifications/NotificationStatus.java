package com.theraply.notifications;

/** How far a notification got (section 5.13). */
public enum NotificationStatus {
  /** Created, not yet dispatched — a scheduled reminder waiting for its time. */
  PENDING,
  /** Handed to at least one channel successfully. */
  SENT,
  /** Every channel failed. */
  FAILED,
  /** The user's preferences ruled out every channel, so nothing was sent. */
  SUPPRESSED
}
