package com.theraply.patients.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.patients.OnboardingStep;
import com.theraply.patients.PatientProfileSnapshot;
import com.theraply.patients.domain.PatientProfile;
import com.theraply.patients.infra.PatientProfileRepository;
import com.theraply.patients.infra.SnapshotStore;
import com.theraply.shared.error.BusinessRuleException;
import com.theraply.shared.vocabulary.Vocabularies.AgeRange;
import com.theraply.shared.vocabulary.Vocabularies.Approach;
import com.theraply.shared.vocabulary.Vocabularies.CommunicationStyle;
import com.theraply.shared.vocabulary.Vocabularies.Concern;
import com.theraply.shared.vocabulary.Vocabularies.Gender;
import com.theraply.shared.vocabulary.Vocabularies.PreferenceStrength;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import com.theraply.shared.vocabulary.Vocabularies.TherapyGoal;
import java.time.Clock;
import java.time.Instant;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Resumable onboarding (section 5.2). Each step is saved on its own; completing the questionnaire
 * takes a profile snapshot, which is what matching consumes.
 */
@Service
public class OnboardingService {

  /** One step's answers. Only the fields belonging to the step are read. */
  public record StepAnswers(
      AgeRange ageRange,
      Set<Concern> concerns,
      String goalNotes,
      Set<TherapyGoal> goals,
      Gender preferredGender,
      PreferenceStrength genderStrength,
      Set<String> languages,
      PreferenceStrength languageStrength,
      Set<Approach> approaches,
      Set<SessionFormat> formats,
      CommunicationStyle communicationStyle,
      Boolean specialCategoryOptIn,
      String culturalPreferences,
      String religiousConsiderations) {

    /** Free-text and special-category answers are personal data (N7). */
    @Override
    public String toString() {
      return "StepAnswers[]";
    }
  }

  private final PatientProfileRepository profiles;
  private final SnapshotStore snapshots;
  private final AuditService audit;
  private final Clock clock;

  OnboardingService(
      PatientProfileRepository profiles, SnapshotStore snapshots, AuditService audit, Clock clock) {
    this.profiles = profiles;
    this.snapshots = snapshots;
    this.audit = audit;
    this.clock = clock;
  }

  /** The profile, created empty on first access so a patient can start anywhere in the flow. */
  @Transactional
  public PatientProfile profileOf(UUID patientId) {
    return profiles
        .findById(patientId)
        .orElseGet(() -> profiles.save(new PatientProfile(patientId, clock.instant())));
  }

  @Transactional(readOnly = true)
  public java.util.Optional<PatientProfile> findProfile(UUID patientId) {
    return profiles.findById(patientId);
  }

  @Transactional
  public PatientProfile saveStep(UUID patientId, OnboardingStep step, StepAnswers answers) {
    Instant now = clock.instant();
    PatientProfile profile = profileOf(patientId);

    switch (step) {
      case ABOUT_YOU -> profile.setAboutYou(answers.ageRange(), now);
      case CONCERNS -> profile.setConcerns(orEmpty(answers.concerns()), answers.goalNotes(), now);
      case GOALS -> profile.setGoals(orEmpty(answers.goals()), now);
      case THERAPIST_PREFERENCES ->
          profile.setTherapistPreferences(
              answers.preferredGender(),
              answers.genderStrength(),
              orEmpty(answers.languages()),
              answers.languageStrength(),
              orEmpty(answers.approaches()),
              now);
      case SESSION_PREFERENCES ->
          profile.setSessionPreferences(
              orEmpty(answers.formats()), answers.communicationStyle(), now);
      case CULTURAL_CONTEXT ->
          profile.setCulturalContext(
              Boolean.TRUE.equals(answers.specialCategoryOptIn()),
              answers.culturalPreferences(),
              answers.religiousConsiderations(),
              now);
    }

    profile.recordStep(step, now);
    // If the profile was already complete, keep the snapshot in step with the new answers.
    if (profile.isOnboardingComplete()) {
      snapshots.save(profile.toSnapshot(now));
    }
    return profile;
  }

  /**
   * Finishes onboarding and takes the first snapshot.
   *
   * @throws BusinessRuleException when a required step is still missing
   */
  @Transactional
  public PatientProfileSnapshot complete(UUID patientId) {
    Instant now = clock.instant();
    PatientProfile profile = profileOf(patientId);

    if (!profile.canComplete()) {
      throw new BusinessRuleException(
          "onboarding-incomplete",
          Map.of(
              "remainingSteps",
              profile.remainingRequiredSteps().stream().map(Enum::name).toList()));
    }

    profile.markOnboardingComplete(now);
    PatientProfileSnapshot snapshot = profile.toSnapshot(now);
    snapshots.save(snapshot);

    audit.record(
        new AuditEntry(
            "ONBOARDING_COMPLETED",
            "PATIENT_PROFILE",
            patientId.toString(),
            patientId,
            AuditOutcome.SUCCESS));
    return snapshot;
  }

  /**
   * The latest stored snapshot, or one taken now when the profile is complete but unsnapshotted.
   */
  @Transactional
  public java.util.Optional<PatientProfileSnapshot> currentSnapshot(UUID patientId) {
    return snapshots
        .findLatest(patientId)
        .or(
            () ->
                profiles
                    .findById(patientId)
                    .filter(PatientProfile::isOnboardingComplete)
                    .map(profile -> profile.toSnapshot(clock.instant())));
  }

  private static <T> Set<T> orEmpty(Set<T> values) {
    return values == null ? Set.of() : values;
  }
}
