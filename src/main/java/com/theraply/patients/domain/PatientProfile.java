package com.theraply.patients.domain;

import com.theraply.patients.OnboardingStep;
import com.theraply.patients.PatientProfileSnapshot;
import com.theraply.shared.crypto.EncryptedStringConverter;
import com.theraply.shared.privacy.Sensitive;
import com.theraply.shared.vocabulary.Vocabularies.AgeRange;
import com.theraply.shared.vocabulary.Vocabularies.Approach;
import com.theraply.shared.vocabulary.Vocabularies.CommunicationStyle;
import com.theraply.shared.vocabulary.Vocabularies.Concern;
import com.theraply.shared.vocabulary.Vocabularies.Gender;
import com.theraply.shared.vocabulary.Vocabularies.PreferenceStrength;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import com.theraply.shared.vocabulary.Vocabularies.TherapyGoal;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.MapKeyColumn;
import jakarta.persistence.MapKeyEnumerated;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.EnumMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * A patient's answers to onboarding. Saved step by step so the flow is resumable, and read as a
 * whole by matching through {@link #toSnapshot()}.
 *
 * <p>Cultural and religious answers are special-category data: optional, encrypted at rest (N5),
 * excluded from any snapshot unless the patient explicitly opted in.
 */
@Entity
@Table(name = "patient_profile")
@Sensitive
public class PatientProfile {

  @Id
  @Column(name = "user_id")
  private UUID userId;

  @Enumerated(EnumType.STRING)
  @Column(name = "age_range")
  private AgeRange ageRange;

  @Enumerated(EnumType.STRING)
  @Column(name = "preferred_gender")
  private Gender preferredGender;

  @Enumerated(EnumType.STRING)
  @Column(name = "preferred_gender_strength", nullable = false)
  private PreferenceStrength preferredGenderStrength = PreferenceStrength.NONE;

  @Enumerated(EnumType.STRING)
  @Column(name = "language_strength", nullable = false)
  private PreferenceStrength languageStrength = PreferenceStrength.NONE;

  @Enumerated(EnumType.STRING)
  @Column(name = "communication_style")
  private CommunicationStyle communicationStyle;

  @Convert(converter = EncryptedStringConverter.class)
  @Column(name = "cultural_preferences")
  private String culturalPreferences;

  @Convert(converter = EncryptedStringConverter.class)
  @Column(name = "religious_considerations")
  private String religiousConsiderations;

  @Column(name = "special_category_opt_in", nullable = false)
  private boolean specialCategoryOptIn;

  @Convert(converter = EncryptedStringConverter.class)
  @Column(name = "goal_notes")
  private String goalNotes;

  @ElementCollection(fetch = FetchType.EAGER)
  @CollectionTable(name = "patient_profile_concern", joinColumns = @JoinColumn(name = "profile_id"))
  @Column(name = "concern")
  @Enumerated(EnumType.STRING)
  private Set<Concern> concerns = new LinkedHashSet<>();

  @ElementCollection(fetch = FetchType.EAGER)
  @CollectionTable(name = "patient_profile_goal", joinColumns = @JoinColumn(name = "profile_id"))
  @Column(name = "goal")
  @Enumerated(EnumType.STRING)
  private Set<TherapyGoal> goals = new LinkedHashSet<>();

  @ElementCollection(fetch = FetchType.EAGER)
  @CollectionTable(
      name = "patient_profile_approach",
      joinColumns = @JoinColumn(name = "profile_id"))
  @Column(name = "approach")
  @Enumerated(EnumType.STRING)
  private Set<Approach> preferredApproaches = new LinkedHashSet<>();

  @ElementCollection(fetch = FetchType.EAGER)
  @CollectionTable(name = "patient_profile_format", joinColumns = @JoinColumn(name = "profile_id"))
  @Column(name = "format")
  @Enumerated(EnumType.STRING)
  private Set<SessionFormat> preferredFormats = new LinkedHashSet<>();

  @ElementCollection(fetch = FetchType.EAGER)
  @CollectionTable(
      name = "patient_profile_language",
      joinColumns = @JoinColumn(name = "profile_id"))
  @Column(name = "language")
  private Set<String> preferredLanguages = new LinkedHashSet<>();

  /** Which steps have been saved, and when. */
  @ElementCollection(fetch = FetchType.EAGER)
  @CollectionTable(name = "patient_onboarding_step", joinColumns = @JoinColumn(name = "profile_id"))
  @MapKeyColumn(name = "step")
  @MapKeyEnumerated(EnumType.STRING)
  @Column(name = "completed_at", nullable = false)
  private Map<OnboardingStep, Instant> completedSteps = new EnumMap<>(OnboardingStep.class);

  @Column(name = "onboarding_completed_at")
  private Instant onboardingCompletedAt;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected PatientProfile() {}

  public PatientProfile(UUID userId, Instant now) {
    this.userId = userId;
    this.createdAt = now;
    this.updatedAt = now;
  }

  // --- onboarding ---

  public void recordStep(OnboardingStep step, Instant now) {
    completedSteps.put(step, now);
    touch(now);
  }

  public boolean isStepCompleted(OnboardingStep step) {
    return completedSteps.containsKey(step);
  }

  /**
   * Steps that still need answers. CULTURAL_CONTEXT is optional by design: special-category data
   * must never be a condition of using the service.
   */
  public Set<OnboardingStep> remainingRequiredSteps() {
    Set<OnboardingStep> remaining = new LinkedHashSet<>();
    for (OnboardingStep step : OnboardingStep.values()) {
      if (step != OnboardingStep.CULTURAL_CONTEXT && !completedSteps.containsKey(step)) {
        remaining.add(step);
      }
    }
    return remaining;
  }

  public boolean canComplete() {
    return remainingRequiredSteps().isEmpty() && !concerns.isEmpty();
  }

  public void markOnboardingComplete(Instant now) {
    this.onboardingCompletedAt = now;
    touch(now);
  }

  public boolean isOnboardingComplete() {
    return onboardingCompletedAt != null;
  }

  // --- answers ---

  public void setAboutYou(AgeRange ageRange, Instant now) {
    this.ageRange = ageRange;
    touch(now);
  }

  public void setConcerns(Set<Concern> concerns, String goalNotes, Instant now) {
    this.concerns = new LinkedHashSet<>(concerns);
    this.goalNotes = goalNotes;
    touch(now);
  }

  public void setGoals(Set<TherapyGoal> goals, Instant now) {
    this.goals = new LinkedHashSet<>(goals);
    touch(now);
  }

  public void setTherapistPreferences(
      Gender preferredGender,
      PreferenceStrength genderStrength,
      Set<String> languages,
      PreferenceStrength languageStrength,
      Set<Approach> approaches,
      Instant now) {
    this.preferredGender = preferredGender;
    this.preferredGenderStrength =
        genderStrength == null ? PreferenceStrength.NONE : genderStrength;
    this.preferredLanguages = new LinkedHashSet<>(languages);
    this.languageStrength = languageStrength == null ? PreferenceStrength.NONE : languageStrength;
    this.preferredApproaches = new LinkedHashSet<>(approaches);
    touch(now);
  }

  public void setSessionPreferences(
      Set<SessionFormat> formats, CommunicationStyle communicationStyle, Instant now) {
    this.preferredFormats = new LinkedHashSet<>(formats);
    this.communicationStyle = communicationStyle;
    touch(now);
  }

  /**
   * Stores special-category answers. Opting out clears anything previously stored, so withdrawing
   * is a real deletion rather than a hidden flag.
   */
  public void setCulturalContext(
      boolean optIn, String culturalPreferences, String religiousConsiderations, Instant now) {
    this.specialCategoryOptIn = optIn;
    this.culturalPreferences = optIn ? culturalPreferences : null;
    this.religiousConsiderations = optIn ? religiousConsiderations : null;
    touch(now);
  }

  // --- snapshot ---

  /** The profile as matching sees it. Special-category answers appear only with opt-in. */
  public PatientProfileSnapshot toSnapshot(Instant takenAt) {
    return new PatientProfileSnapshot(
        userId,
        takenAt,
        ageRange,
        new HashSet<>(concerns),
        new HashSet<>(goals),
        new HashSet<>(preferredApproaches),
        new HashSet<>(preferredFormats),
        List.copyOf(preferredLanguages),
        languageStrength,
        preferredGender,
        preferredGenderStrength,
        communicationStyle,
        goalNotes,
        specialCategoryOptIn,
        specialCategoryOptIn ? culturalPreferences : null,
        specialCategoryOptIn ? religiousConsiderations : null);
  }

  private void touch(Instant now) {
    this.updatedAt = now;
  }

  // --- accessors ---

  public UUID getUserId() {
    return userId;
  }

  public AgeRange getAgeRange() {
    return ageRange;
  }

  public Gender getPreferredGender() {
    return preferredGender;
  }

  public PreferenceStrength getPreferredGenderStrength() {
    return preferredGenderStrength;
  }

  public PreferenceStrength getLanguageStrength() {
    return languageStrength;
  }

  public CommunicationStyle getCommunicationStyle() {
    return communicationStyle;
  }

  public String getCulturalPreferences() {
    return culturalPreferences;
  }

  public String getReligiousConsiderations() {
    return religiousConsiderations;
  }

  public boolean isSpecialCategoryOptIn() {
    return specialCategoryOptIn;
  }

  public String getGoalNotes() {
    return goalNotes;
  }

  public Set<Concern> getConcerns() {
    return Set.copyOf(concerns);
  }

  public Set<TherapyGoal> getGoals() {
    return Set.copyOf(goals);
  }

  public Set<Approach> getPreferredApproaches() {
    return Set.copyOf(preferredApproaches);
  }

  public Set<SessionFormat> getPreferredFormats() {
    return Set.copyOf(preferredFormats);
  }

  public Set<String> getPreferredLanguages() {
    return Set.copyOf(preferredLanguages);
  }

  public Map<OnboardingStep, Instant> getCompletedSteps() {
    return Map.copyOf(completedSteps);
  }

  public Instant getOnboardingCompletedAt() {
    return onboardingCompletedAt;
  }

  /** Health data: identifiers and counts only (N7). */
  @Override
  public String toString() {
    return "PatientProfile[userId=" + userId + ", concerns=" + concerns.size() + "]";
  }
}
