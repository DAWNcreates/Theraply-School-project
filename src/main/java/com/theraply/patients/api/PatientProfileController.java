package com.theraply.patients.api;

import com.theraply.patients.OnboardingStep;
import com.theraply.patients.application.OnboardingService;
import com.theraply.patients.domain.PatientProfile;
import com.theraply.shared.security.CurrentUser;
import com.theraply.shared.vocabulary.Vocabularies.AgeRange;
import com.theraply.shared.vocabulary.Vocabularies.Approach;
import com.theraply.shared.vocabulary.Vocabularies.CommunicationStyle;
import com.theraply.shared.vocabulary.Vocabularies.Concern;
import com.theraply.shared.vocabulary.Vocabularies.Gender;
import com.theraply.shared.vocabulary.Vocabularies.PreferenceStrength;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import com.theraply.shared.vocabulary.Vocabularies.TherapyGoal;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The patient's own profile and onboarding. Patients only: a therapist has no patient profile, and
 * nobody can reach another patient's profile because the id comes from the token (N1).
 */
@RestController
@RequestMapping("/api/v1/patients/me")
@PreAuthorize("hasRole('PATIENT')")
@Tag(name = "Patient profile")
class PatientProfileController {

  @Schema(description = "The profile as answered so far, plus what onboarding still needs.")
  record ProfileResponse(
      UUID patientId,
      AgeRange ageRange,
      Set<Concern> concerns,
      Set<TherapyGoal> goals,
      Set<Approach> preferredApproaches,
      Set<SessionFormat> preferredFormats,
      Set<String> preferredLanguages,
      PreferenceStrength languageStrength,
      Gender preferredTherapistGender,
      PreferenceStrength genderStrength,
      CommunicationStyle communicationStyle,
      String goalNotes,
      boolean specialCategoryOptIn,
      String culturalPreferences,
      String religiousConsiderations,
      Map<OnboardingStep, Instant> completedSteps,
      List<OnboardingStep> remainingSteps,
      boolean onboardingComplete,
      Instant onboardingCompletedAt) {

    static ProfileResponse of(PatientProfile profile) {
      return new ProfileResponse(
          profile.getUserId(),
          profile.getAgeRange(),
          profile.getConcerns(),
          profile.getGoals(),
          profile.getPreferredApproaches(),
          profile.getPreferredFormats(),
          profile.getPreferredLanguages(),
          profile.getLanguageStrength(),
          profile.getPreferredGender(),
          profile.getPreferredGenderStrength(),
          profile.getCommunicationStyle(),
          profile.getGoalNotes(),
          profile.isSpecialCategoryOptIn(),
          profile.getCulturalPreferences(),
          profile.getReligiousConsiderations(),
          profile.getCompletedSteps(),
          List.copyOf(profile.remainingRequiredSteps()),
          profile.isOnboardingComplete(),
          profile.getOnboardingCompletedAt());
    }

    /** Health data: never log the body (N7). */
    @Override
    public String toString() {
      return "ProfileResponse[patientId=" + patientId + "]";
    }
  }

  @Schema(
      description =
          "Answers for one onboarding step. Only the fields belonging to the step are read; "
              + "cultural and religious answers are stored only with an explicit opt-in.")
  record StepRequest(
      AgeRange ageRange,
      Set<Concern> concerns,
      @Size(max = 2000) String goalNotes,
      Set<TherapyGoal> goals,
      Gender preferredGender,
      PreferenceStrength genderStrength,
      @Size(max = 10) Set<@Size(max = 35) String> languages,
      PreferenceStrength languageStrength,
      Set<Approach> approaches,
      Set<SessionFormat> formats,
      CommunicationStyle communicationStyle,
      Boolean specialCategoryOptIn,
      @Size(max = 2000) String culturalPreferences,
      @Size(max = 2000) String religiousConsiderations) {

    OnboardingService.StepAnswers toAnswers() {
      return new OnboardingService.StepAnswers(
          ageRange,
          concerns,
          goalNotes,
          goals,
          preferredGender,
          genderStrength,
          languages,
          languageStrength,
          approaches,
          formats,
          communicationStyle,
          specialCategoryOptIn,
          culturalPreferences,
          religiousConsiderations);
    }

    @Override
    public String toString() {
      return "StepRequest[]";
    }
  }

  private final OnboardingService onboarding;

  PatientProfileController(OnboardingService onboarding) {
    this.onboarding = onboarding;
  }

  @GetMapping("/profile")
  @Operation(summary = "My patient profile and onboarding progress")
  ProfileResponse profile() {
    return ProfileResponse.of(onboarding.profileOf(currentPatientId()));
  }

  @PatchMapping("/onboarding/{step}")
  @Operation(summary = "Save one onboarding step; steps may be saved in any order and revisited")
  ProfileResponse saveStep(
      @PathVariable OnboardingStep step, @Valid @RequestBody StepRequest request) {
    return ProfileResponse.of(onboarding.saveStep(currentPatientId(), step, request.toAnswers()));
  }

  @PostMapping("/onboarding/complete")
  @Operation(summary = "Finish onboarding and take the profile snapshot matching will use")
  ProfileResponse complete() {
    UUID patientId = currentPatientId();
    onboarding.complete(patientId);
    return ProfileResponse.of(onboarding.profileOf(patientId));
  }

  private static UUID currentPatientId() {
    return CurrentUser.require().id();
  }
}
