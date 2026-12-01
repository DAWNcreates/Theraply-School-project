package com.theraply.patients;

/**
 * The onboarding questionnaire, one step at a time. Steps are saved independently so the flow is
 * resumable; the order here is the order the client should present, not an enforced sequence.
 */
public enum OnboardingStep {
  /** Age range and what the patient is dealing with. */
  ABOUT_YOU,
  /** Controlled concerns plus free-text goal notes. */
  CONCERNS,
  /** Goals from the vocabulary. */
  GOALS,
  /** Preferred therapist gender, languages, and how strongly each is held. */
  THERAPIST_PREFERENCES,
  /** Preferred session formats and communication style. */
  SESSION_PREFERENCES,
  /** Optional special-category answers; only stored when the patient opts in (N5). */
  CULTURAL_CONTEXT
}
