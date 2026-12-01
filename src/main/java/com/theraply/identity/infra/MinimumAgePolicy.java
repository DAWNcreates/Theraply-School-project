package com.theraply.identity.infra;

import com.theraply.identity.domain.AgePolicy;
import java.time.LocalDate;
import java.time.Period;
import org.springframework.stereotype.Component;

/**
 * Simple "must have reached N birthdays" rule. Default 18; jurisdiction-specific rules and parental
 * consent are TODO(legal-review).
 */
@Component
class MinimumAgePolicy implements AgePolicy {

  private final int minimumAge;

  MinimumAgePolicy(IdentityProperties properties) {
    this.minimumAge = properties.minimumAge();
  }

  @Override
  public int minimumAge() {
    return minimumAge;
  }

  @Override
  public boolean isEligible(LocalDate dateOfBirth, LocalDate today) {
    if (dateOfBirth == null || dateOfBirth.isAfter(today)) {
      return false;
    }
    return Period.between(dateOfBirth, today).getYears() >= minimumAge;
  }
}
