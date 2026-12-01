package com.theraply.wellbeing.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.care.CareAccessPolicy;
import com.theraply.care.SharingScope;
import com.theraply.shared.error.NotFoundException;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * The single gate every therapist read of wellbeing data passes through (section 5.10).
 *
 * <p>All the sub-areas — journal, check-ins, goals, worksheets — share one check rather than each
 * implementing its own, because four nearly-identical authorization paths is four chances to get it
 * wrong once. Reads are audited here for the same reason: an audit call that a sub-area has to
 * remember is an audit call that will eventually be forgotten (N6).
 *
 * <p>A patient reaching their own data needs no scope. A therapist needs an active care
 * relationship <em>and</em> the specific scope. Journal entries are the exception and are not
 * covered by any scope: they are shared one entry at a time (N3).
 */
@Service
public class SharingPolicy {

  private final CareAccessPolicy care;
  private final AuditService audit;

  SharingPolicy(CareAccessPolicy care, AuditService audit) {
    this.care = care;
    this.audit = audit;
  }

  /** True when the caller is the patient themselves. */
  public boolean isOwner(UUID callerId, UUID patientId) {
    return callerId.equals(patientId);
  }

  /**
   * Refuses unless the caller owns the data or holds the scope.
   *
   * <p>404 rather than 403 throughout: a therapist without the MOOD scope should not be able to
   * learn that a patient has been recording their mood.
   *
   * @param resourceType what is being read, for the audit record
   */
  public void requireAccess(
      UUID callerId, UUID patientId, SharingScope scope, String resourceType) {

    if (isOwner(callerId, patientId)) {
      return;
    }
    if (care.canAccess(callerId, patientId, scope)) {
      audit.record(
          new AuditEntry(
              "WELLBEING_READ", resourceType, scope.name(), patientId, AuditOutcome.SUCCESS));
      return;
    }
    audit.record(
        new AuditEntry(
            "WELLBEING_READ", resourceType, scope.name(), patientId, AuditOutcome.DENIED));
    throw new NotFoundException();
  }

  /** Whether a therapist currently holds a scope, without throwing — for the workspace view. */
  public boolean hasScope(UUID therapistId, UUID patientId, SharingScope scope) {
    return care.canAccess(therapistId, patientId, scope);
  }

  /**
   * Only the patient may write their own wellbeing data. A therapist assigns worksheets and reviews
   * goals, which are separate operations with their own checks — they never write on a patient's
   * behalf.
   */
  public void requireOwner(UUID callerId, UUID patientId) {
    if (!isOwner(callerId, patientId)) {
      throw new NotFoundException();
    }
  }

  /** Whether these two are in an active care relationship at all. */
  public boolean hasActiveRelationship(UUID therapistId, UUID patientId) {
    return care.hasActiveRelationship(therapistId, patientId);
  }
}
