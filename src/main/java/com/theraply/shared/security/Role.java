package com.theraply.shared.security;

/** Platform roles (ADR-0005: no further roles until a flow requires them). */
public enum Role {
  PATIENT,
  THERAPIST,
  ADMIN;

  /** Spring Security authority name. */
  public String authority() {
    return "ROLE_" + name();
  }
}
