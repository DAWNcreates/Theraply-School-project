package com.theraply.matching;

import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

/** Where a therapist change request has got to (section 5.5). */
public enum ChangeRequestStatus {
  /** The patient has asked to move and is looking at fresh recommendations. */
  OPEN,
  /** They chose a new therapist; the old relationship ended and a new one started. */
  RESOLVED,
  /** They changed their mind. The existing relationship is untouched. */
  CANCELLED;

  private static final Map<ChangeRequestStatus, Set<ChangeRequestStatus>> ALLOWED =
      Map.of(
          OPEN, EnumSet.of(RESOLVED, CANCELLED),
          RESOLVED, EnumSet.noneOf(ChangeRequestStatus.class),
          CANCELLED, EnumSet.noneOf(ChangeRequestStatus.class));

  /** The explicit transition table (architecture rule 4). */
  public boolean canTransitionTo(ChangeRequestStatus target) {
    return ALLOWED.getOrDefault(this, Set.of()).contains(target);
  }

  public boolean isOpen() {
    return this == OPEN;
  }
}
