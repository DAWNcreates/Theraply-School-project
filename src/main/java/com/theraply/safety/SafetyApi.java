package com.theraply.safety;

import java.util.UUID;

/** What other modules may ask the safety module besides assessing text. */
public interface SafetyApi {

  /** Whether this patient has an incident that is not yet resolved — a workspace attention rule. */
  boolean hasOpenIncident(UUID patientId);
}
