package com.theraply.safety;

/** Where the text being assessed came from (section 6.4). */
public enum SafetySource {
  /** A patient's message to their therapist. Assessed after delivery; never blocked. */
  MESSAGE,
  /** A journal entry. Assessed after saving; never blocked. */
  JOURNAL,
  /** What a patient typed to an AI feature. Blocking. */
  AI_INPUT,
  /** What an AI feature was about to say. Blocking. */
  AI_OUTPUT;

  /**
   * Whether the assessment may stop the flow. Only AI paths block: human-to-human contact is never
   * withheld pending a machine's opinion (N13).
   */
  public boolean isBlocking() {
    return this == AI_INPUT || this == AI_OUTPUT;
  }
}
