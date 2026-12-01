package com.theraply.workspace;

/**
 * Why a patient is flagged as needing attention (section 5.11).
 *
 * <p>Every flag carries one of these. The brief requires each item to state its reason, and a code
 * rather than a sentence means the client can translate it and the therapist can tell at a glance
 * whether it is something they need to act on or something they already know about.
 */
public enum AttentionReason {
  /** A safety flag is open for this patient. Raised by the safety module in Phase 9. */
  OPEN_SAFETY_FLAG,
  /** A worksheet is past its due date. */
  OVERDUE_WORKSHEET,
  /** The patient has stopped checking in. */
  MISSED_CHECK_INS,
  /** Mood has fallen across the last several check-ins. */
  SUSTAINED_MOOD_DECLINE,
  /** No message and no session for a while. */
  NO_RECENT_CONTACT
}
