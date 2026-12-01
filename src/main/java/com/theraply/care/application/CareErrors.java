package com.theraply.care.application;

import com.theraply.shared.error.ApiException;
import com.theraply.shared.error.BusinessRuleException;
import com.theraply.shared.error.ConflictException;
import java.util.Map;

/** Failures specific to care relationships. */
public final class CareErrors {

  private CareErrors() {}

  /**
   * The patient already has a therapist. Switching goes through a change request so the old
   * relationship is ended in the same transaction as the new one starts (section 5.5).
   */
  public static ApiException alreadyInCare() {
    return new ConflictException("already-in-care", Map.of());
  }

  /** The therapist is not verified, not accepting patients, or at capacity. */
  public static ApiException therapistUnavailable() {
    return new BusinessRuleException("therapist-unavailable");
  }

  public static ApiException onboardingIncomplete() {
    return new BusinessRuleException("onboarding-incomplete");
  }

  public static ApiException relationshipAlreadyEnded() {
    return new BusinessRuleException("relationship-already-ended");
  }

  /** Sharing data with a therapist needs the consent that covers it (N4). */
  public static ApiException consentRequired(String consentType) {
    return new BusinessRuleException("consent-required", Map.of("consentType", consentType));
  }
}
