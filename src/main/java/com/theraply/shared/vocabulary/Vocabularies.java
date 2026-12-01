package com.theraply.shared.vocabulary;

/**
 * Controlled lists shared by patient profiles and therapist profiles (section 5.2). Matching
 * depends on both sides using the same terms, so they live in the kernel rather than in either
 * module.
 *
 * <p>Labels are not stored here: clients resolve them from {@code messages*.properties} through
 * {@code GET /api/v1/reference/{vocabulary}}, so a new language needs no code change.
 */
public final class Vocabularies {

  private Vocabularies() {}

  /** What a patient seeks help with, and what a therapist treats. */
  public enum Concern {
    ANXIETY,
    DEPRESSION,
    STRESS,
    RELATIONSHIP_PROBLEMS,
    GRIEF,
    TRAUMA,
    SELF_ESTEEM,
    WORK_SCHOOL_STRESS,
    SLEEP,
    FAMILY_PROBLEMS
  }

  /** What a patient wants to achieve. Free-text goals are stored separately. */
  public enum TherapyGoal {
    MANAGE_ANXIETY,
    IMPROVE_RELATIONSHIPS,
    IMPROVE_SLEEP,
    DEVELOP_COPING_MECHANISMS,
    PROCESS_GRIEF,
    IMPROVE_CONFIDENCE
  }

  /** Therapeutic approaches. */
  public enum Approach {
    CBT,
    DBT,
    ACT,
    MINDFULNESS,
    PSYCHODYNAMIC,
    SOLUTION_FOCUSED
  }

  /** How a session is conducted. */
  public enum SessionFormat {
    VIDEO,
    AUDIO,
    TEXT
  }

  /** How strongly a preference is held. MUST is a hard filter in matching; PREFER only scores. */
  public enum PreferenceStrength {
    MUST,
    PREFER,
    NONE
  }

  /** Self-described gender, used for the therapist-gender preference. */
  public enum Gender {
    FEMALE,
    MALE,
    NON_BINARY,
    PREFER_NOT_TO_SAY
  }

  /** How a patient prefers to be communicated with. */
  public enum CommunicationStyle {
    DIRECT,
    GENTLE,
    STRUCTURED,
    EXPLORATORY
  }

  /** Broad age band; the exact date of birth stays in the identity module. */
  public enum AgeRange {
    AGE_18_24,
    AGE_25_34,
    AGE_35_44,
    AGE_45_54,
    AGE_55_64,
    AGE_65_PLUS
  }
}
