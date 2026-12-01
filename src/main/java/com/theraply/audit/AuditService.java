package com.theraply.audit;

/**
 * Append-only audit log (N6). The write commits in its own transaction, so an audit record survives
 * a rolled-back business transaction, and a failed audit write fails the calling operation.
 */
public interface AuditService {

  /**
   * Records {@code entry} for the current authenticated user, or for {@code SYSTEM} outside a
   * request.
   */
  void record(AuditEntry entry);
}
