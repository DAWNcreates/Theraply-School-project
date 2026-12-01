package com.theraply.identity;

/**
 * Account lifecycle. PENDING accounts may sign in (a therapist must complete their profile before
 * verification) but are excluded from discovery and from starting care relationships.
 */
public enum UserStatus {
  PENDING,
  ACTIVE,
  SUSPENDED,
  DELETED;

  /** Whether an account in this state may obtain tokens. */
  public boolean canSignIn() {
    return this == PENDING || this == ACTIVE;
  }
}
