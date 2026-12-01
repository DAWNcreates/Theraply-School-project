package com.theraply.care;

/**
 * What a patient may share with the therapist treating them (section 5.4). Scopes are chosen when
 * the relationship starts and can be changed at any time; every change is audited.
 *
 * <p>Journal entries are deliberately absent: they are private by default and shared one entry at a
 * time (N3, section 5.10). Private therapist notes are absent for the opposite reason — they are
 * never patient-visible and never leave the clinical module (N2).
 */
public enum SharingScope {
  /** The onboarding answers: concerns, goals, preferences. */
  INTAKE,
  /** Mood check-ins and their trend. */
  MOOD,
  /** Therapy goals and progress against them. */
  GOALS,
  /** Worksheet and exercise submissions. */
  WORKSHEETS,
  /** Summaries of sessions the patient can also see. */
  SESSION_SUMMARIES
}
