package com.theraply.shared.config;

/**
 * Marker for beans that must never run in production: fake adapters, dev keys, demo seeders. Under
 * the {@code prod} profile the {@link ProductionSafetyGuard} refuses to start the application if
 * any bean implementing this interface exists.
 */
public interface NonProductionComponent {

  /** Short, human-readable description used in the startup failure message (no secrets). */
  default String describe() {
    return getClass().getSimpleName();
  }
}
