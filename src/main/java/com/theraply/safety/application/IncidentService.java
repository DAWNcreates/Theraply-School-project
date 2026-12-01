package com.theraply.safety.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.safety.domain.SafetyIncident;
import com.theraply.safety.infra.SafetyIncidentRepository;
import com.theraply.shared.error.BusinessRuleException;
import com.theraply.shared.error.NotFoundException;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The review queue: acknowledge, review, resolve (section 6.4).
 *
 * <p>An incident carries levels, sources and timestamps — no text. Reading what triggered it means
 * going to the moderation case or the source module, which is a separate, reasoned and audited act.
 * Who may work this queue is {@code ADMIN} for now; whether it needs its own clinical role is
 * ADR-0005 and {@code TODO(clinical-review)}.
 */
@Service
public class IncidentService {

  private final SafetyIncidentRepository incidents;
  private final AuditService audit;
  private final Clock clock;

  IncidentService(SafetyIncidentRepository incidents, AuditService audit, Clock clock) {
    this.incidents = incidents;
    this.audit = audit;
    this.clock = clock;
  }

  /** The queue, urgent first then oldest first. */
  @Transactional(readOnly = true)
  public Page<SafetyIncident> queue(List<SafetyIncident.Status> statuses, Pageable pageable) {
    List<SafetyIncident.Status> wanted =
        statuses == null || statuses.isEmpty()
            ? List.of(
                SafetyIncident.Status.OPEN,
                SafetyIncident.Status.ACKNOWLEDGED,
                SafetyIncident.Status.IN_REVIEW)
            : statuses;
    return incidents.findByStatusInOrderByUrgentDescOpenedAtAsc(wanted, pageable);
  }

  @Transactional(readOnly = true)
  public SafetyIncident require(UUID incidentId) {
    return incidents.findById(incidentId).orElseThrow(NotFoundException::new);
  }

  @Transactional
  public SafetyIncident acknowledge(UUID incidentId, UUID actorId) {
    return apply(
        incidentId,
        "SAFETY_INCIDENT_ACKNOWLEDGED",
        incident -> incident.acknowledge(actorId, clock.instant()));
  }

  @Transactional
  public SafetyIncident startReview(UUID incidentId) {
    return apply(
        incidentId,
        "SAFETY_INCIDENT_REVIEW_STARTED",
        incident -> incident.startReview(clock.instant()));
  }

  @Transactional
  public SafetyIncident resolve(UUID incidentId, UUID actorId, String resolutionCode) {
    return apply(
        incidentId,
        "SAFETY_INCIDENT_RESOLVED",
        incident -> incident.resolve(actorId, resolutionCode, clock.instant()));
  }

  private SafetyIncident apply(
      UUID incidentId, String action, Consumer<SafetyIncident> transition) {
    SafetyIncident incident = require(incidentId);
    try {
      transition.accept(incident);
    } catch (IllegalStateException e) {
      throw new BusinessRuleException(
          "invalid-incident-transition", Map.of("status", incident.getStatus().name()));
    }
    audit.record(
        new AuditEntry(
            action,
            "SAFETY_INCIDENT",
            incidentId.toString(),
            incident.getPatientId(),
            AuditOutcome.SUCCESS));
    return incidents.save(incident);
  }
}
