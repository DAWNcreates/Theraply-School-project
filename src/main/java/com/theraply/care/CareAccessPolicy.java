package com.theraply.care;

import java.util.Set;
import java.util.UUID;

/**
 * The single place that answers "may this therapist see this patient's data?" (section 5.4). Every
 * module that serves patient data to a therapist asks here first, so revocation has one
 * implementation and one set of tests rather than one per feature.
 *
 * <p>It fails closed: no relationship, an ended relationship, a scope that was never granted, or a
 * withdrawn consent all give {@code false}.
 */
public interface CareAccessPolicy {

  /**
   * Whether {@code therapistId} may read data of kind {@code scope} belonging to {@code patientId}
   * right now.
   */
  boolean canAccess(UUID therapistId, UUID patientId, SharingScope scope);

  /** The same question, phrased so a caller can refuse with 404 rather than 403 (IDOR). */
  boolean hasActiveRelationship(UUID therapistId, UUID patientId);

  /** The scopes currently granted, empty when there is no active relationship. */
  Set<SharingScope> grantedScopes(UUID therapistId, UUID patientId);
}
