package com.theraply.messaging;

import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

/** Whether a conversation still accepts messages (section 5.7). */
public enum ConversationStatus {
  /** The care relationship is active; both parties may write. */
  OPEN,
  /**
   * The care relationship ended. Nobody may write again. The patient keeps the history; whether the
   * therapist can still read it is decided by {@code CareAccessPolicy}, not by this status.
   */
  READ_ONLY;

  private static final Map<ConversationStatus, Set<ConversationStatus>> ALLOWED =
      Map.of(
          OPEN, EnumSet.of(READ_ONLY),
          READ_ONLY, EnumSet.noneOf(ConversationStatus.class));

  /** The explicit transition table (architecture rule 4). */
  public boolean canTransitionTo(ConversationStatus target) {
    return ALLOWED.getOrDefault(this, Set.of()).contains(target);
  }

  public boolean acceptsMessages() {
    return this == OPEN;
  }
}
