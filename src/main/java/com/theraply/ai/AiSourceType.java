package com.theraply.ai;

/**
 * What a retrievable excerpt came from (section 6.2).
 *
 * <p>This is an allowlist, and the reason it is an enum rather than a string: a private therapist
 * note has no value here, so there is no value to give it (N2). Adding a member is a deliberate act
 * that has to answer "is this the patient's own material, or something shared with them".
 */
public enum AiSourceType {
  JOURNAL_ENTRY,
  WORKSHEET_SUBMISSION,
  SESSION_SUMMARY,
  CHECK_IN,
  GOAL
}
