package com.theraply.shared.config;

import java.util.List;

/**
 * Extension point for module-specific production readiness checks (for example unverified crisis
 * resources, default secrets). Every bean of this type is consulted by the {@link
 * ProductionSafetyGuard} under the {@code prod} profile.
 */
public interface ProductionCheck {

  /** Returns one message per violation; an empty list means the check passed. */
  List<String> violations();
}
