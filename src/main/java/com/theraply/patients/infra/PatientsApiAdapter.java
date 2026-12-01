package com.theraply.patients.infra;

import com.theraply.patients.PatientProfileSnapshot;
import com.theraply.patients.PatientsApi;
import com.theraply.patients.application.OnboardingService;
import com.theraply.patients.domain.PatientProfile;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;

@Service
class PatientsApiAdapter implements PatientsApi {

  private final OnboardingService onboarding;

  PatientsApiAdapter(OnboardingService onboarding) {
    this.onboarding = onboarding;
  }

  @Override
  public Optional<PatientProfileSnapshot> currentSnapshot(UUID patientId) {
    return onboarding.currentSnapshot(patientId);
  }

  @Override
  public boolean hasCompletedOnboarding(UUID patientId) {
    return onboarding
        .findProfile(patientId)
        .map(PatientProfile::isOnboardingComplete)
        .orElse(false);
  }
}
