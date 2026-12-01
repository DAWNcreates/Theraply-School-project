package com.theraply.therapists;

import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

/**
 * Where a therapist stands with licence verification (section 5.16). Owned by the therapists module
 * because discovery depends on it; the admin module drives the transitions.
 */
public enum VerificationStatus {
  /** Registered, documents not yet reviewed. */
  PENDING,
  /** An administrator has picked the case up. */
  IN_REVIEW,
  /** Licence checked; the therapist is discoverable. */
  VERIFIED,
  /** Rejected; the therapist may correct and resubmit. */
  REJECTED,
  /** The licence ran out. Set by the nightly job, not by a person. */
  EXPIRED,
  /** Withdrawn by an administrator, for example during a moderation case. */
  SUSPENDED;

  private static final Map<VerificationStatus, Set<VerificationStatus>> ALLOWED =
      Map.of(
          PENDING, EnumSet.of(IN_REVIEW, REJECTED, VERIFIED),
          IN_REVIEW, EnumSet.of(VERIFIED, REJECTED, PENDING),
          VERIFIED, EnumSet.of(EXPIRED, SUSPENDED, PENDING),
          REJECTED, EnumSet.of(PENDING),
          EXPIRED, EnumSet.of(PENDING, IN_REVIEW),
          SUSPENDED, EnumSet.of(PENDING, IN_REVIEW, VERIFIED));

  /** The explicit transition table (architecture rule 4). */
  public boolean canTransitionTo(VerificationStatus target) {
    return ALLOWED.getOrDefault(this, Set.of()).contains(target);
  }

  /** Only a verified therapist is discoverable and may take on patients. */
  public boolean allowsDiscovery() {
    return this == VERIFIED;
  }

  /** Whether the case is still waiting for a decision. */
  public boolean isOpen() {
    return this == PENDING || this == IN_REVIEW;
  }
}
