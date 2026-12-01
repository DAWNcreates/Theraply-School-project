package com.theraply.patients;

import java.util.Optional;
import java.util.UUID;

/** What other modules may ask the patients module. */
public interface PatientsApi {

  /** The patient's current structured profile, or empty when onboarding has not started. */
  Optional<PatientProfileSnapshot> currentSnapshot(UUID patientId);

  /** Whether the patient finished onboarding, which matching and booking require. */
  boolean hasCompletedOnboarding(UUID patientId);
}
