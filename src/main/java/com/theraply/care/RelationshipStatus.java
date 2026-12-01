package com.theraply.care;

import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

/**
 * The life of a care relationship. Ending is final: resuming with the same therapist starts a new
 * relationship, so the periods a therapist had access are never ambiguous after the fact.
 */
public enum RelationshipStatus {
  /** The therapist is treating the patient and may see data within the granted scopes. */
  ACTIVE,
  /** Over. The therapist's access is revoked immediately (section 5.4). */
  ENDED;

  private static final Map<RelationshipStatus, Set<RelationshipStatus>> ALLOWED =
      Map.of(ACTIVE, EnumSet.of(ENDED), ENDED, EnumSet.noneOf(RelationshipStatus.class));

  /** The explicit transition table (architecture rule 4). */
  public boolean canTransitionTo(RelationshipStatus target) {
    return ALLOWED.getOrDefault(this, Set.of()).contains(target);
  }

  public boolean grantsAccess() {
    return this == ACTIVE;
  }
}
