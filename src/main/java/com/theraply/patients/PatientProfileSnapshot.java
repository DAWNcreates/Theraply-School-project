package com.theraply.patients;

import com.theraply.shared.vocabulary.Vocabularies.AgeRange;
import com.theraply.shared.vocabulary.Vocabularies.Approach;
import com.theraply.shared.vocabulary.Vocabularies.CommunicationStyle;
import com.theraply.shared.vocabulary.Vocabularies.Concern;
import com.theraply.shared.vocabulary.Vocabularies.Gender;
import com.theraply.shared.vocabulary.Vocabularies.PreferenceStrength;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import com.theraply.shared.vocabulary.Vocabularies.TherapyGoal;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * The structured profile as it stood at one moment, which is what matching consumes (section 6.1).
 * Runs are persisted against a snapshot so a recommendation can be reproduced later even after the
 * patient edits their profile.
 *
 * <p>Special-category answers are present only when the patient opted in; otherwise the fields are
 * null and matching must not use them (N5).
 */
public record PatientProfileSnapshot(
    UUID patientId,
    Instant takenAt,
    AgeRange ageRange,
    Set<Concern> concerns,
    Set<TherapyGoal> goals,
    Set<Approach> preferredApproaches,
    Set<SessionFormat> preferredFormats,
    List<String> preferredLanguages,
    PreferenceStrength languageStrength,
    Gender preferredTherapistGender,
    PreferenceStrength genderStrength,
    CommunicationStyle communicationStyle,
    String goalNotes,
    boolean specialCategoryOptIn,
    String culturalPreferences,
    String religiousConsiderations) {

  public PatientProfileSnapshot {
    concerns = concerns == null ? Set.of() : Set.copyOf(concerns);
    goals = goals == null ? Set.of() : Set.copyOf(goals);
    preferredApproaches = preferredApproaches == null ? Set.of() : Set.copyOf(preferredApproaches);
    preferredFormats = preferredFormats == null ? Set.of() : Set.copyOf(preferredFormats);
    preferredLanguages = preferredLanguages == null ? List.of() : List.copyOf(preferredLanguages);
    languageStrength = languageStrength == null ? PreferenceStrength.NONE : languageStrength;
    genderStrength = genderStrength == null ? PreferenceStrength.NONE : genderStrength;
  }

  /** Free text and special-category answers are personal: identifiers and counts only (N7). */
  @Override
  public String toString() {
    return "PatientProfileSnapshot[patientId="
        + patientId
        + ", takenAt="
        + takenAt
        + ", concerns="
        + concerns.size()
        + ", goals="
        + goals.size()
        + "]";
  }
}
