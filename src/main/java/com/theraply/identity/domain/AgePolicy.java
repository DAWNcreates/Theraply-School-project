package com.theraply.identity.domain;

import java.time.LocalDate;

/**
 * Eligibility by age (N10). A port, because the rule is jurisdictional: the minimum age is
 * configurable and the real rule needs {@code TODO(legal-review)} (see docs/OPEN_QUESTIONS.md).
 */
public interface AgePolicy {

  int minimumAge();

  /** Whether someone born on {@code dateOfBirth} is eligible on {@code today}. */
  boolean isEligible(LocalDate dateOfBirth, LocalDate today);
}
