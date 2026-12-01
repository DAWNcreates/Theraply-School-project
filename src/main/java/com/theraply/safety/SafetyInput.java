package com.theraply.safety;

import java.util.UUID;

/**
 * What to assess (section 6.4).
 *
 * @param sourceRef the message, entry or AI exchange the text belongs to, for traceability
 * @param language a BCP 47 tag; the rule layer picks its lexicon by it
 */
public record SafetyInput(
    SafetySource source, UUID patientId, UUID sourceRef, String text, String language) {

  /** The text is whatever the patient wrote: it must never reach a log line (N7). */
  @Override
  public String toString() {
    return "SafetyInput[source=" + source + ", sourceRef=" + sourceRef + "]";
  }
}
