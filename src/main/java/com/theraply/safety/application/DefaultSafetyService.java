package com.theraply.safety.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.care.CareApi;
import com.theraply.identity.IdentityApi;
import com.theraply.identity.UserAccount;
import com.theraply.safety.RiskAssessment;
import com.theraply.safety.RiskClassifier;
import com.theraply.safety.RiskLevel;
import com.theraply.safety.SafetyApi;
import com.theraply.safety.SafetyEscalated;
import com.theraply.safety.SafetyInput;
import com.theraply.safety.SafetyService;
import com.theraply.safety.SafetySource;
import com.theraply.safety.domain.AssessmentRecord;
import com.theraply.safety.domain.RuleLayer;
import com.theraply.safety.domain.SafetyIncident;
import com.theraply.safety.infra.AssessmentRecordRepository;
import com.theraply.safety.infra.SafetyIncidentRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The safety pipeline (section 6.4): two layers, the higher wins, then the escalation policy.
 *
 * <p>Three rules hold throughout:
 *
 * <ul>
 *   <li><b>The rule layer is a floor.</b> The classifier can raise a level, never lower it.
 *   <li><b>AI paths fail closed.</b> If the classifier cannot answer, an AI interaction is blocked,
 *       resources are shown, and a SAFETY_DEGRADED incident is recorded (N13).
 *   <li><b>Human paths never block.</b> A message or journal entry is assessed after it has been
 *       saved; the most an assessment can do there is flag and escalate.
 * </ul>
 *
 * <p>Nothing here diagnoses. The text is read, judged and dropped: the record keeps levels and
 * category codes, never the words (N7).
 */
@Service
class DefaultSafetyService implements SafetyService, SafetyApi {

  private static final Logger log = LoggerFactory.getLogger(DefaultSafetyService.class);

  private final RuleLayer rules;
  private final RiskClassifier classifier;
  private final AssessmentRecordRepository assessments;
  private final SafetyIncidentRepository incidents;
  private final CrisisResourceService resources;
  private final SafetyProperties properties;
  private final IdentityApi identity;
  private final CareApi care;
  private final AuditService audit;
  private final ApplicationEventPublisher events;
  private final Clock clock;

  DefaultSafetyService(
      RuleLayer rules,
      RiskClassifier classifier,
      AssessmentRecordRepository assessments,
      SafetyIncidentRepository incidents,
      CrisisResourceService resources,
      SafetyProperties properties,
      IdentityApi identity,
      CareApi care,
      AuditService audit,
      ApplicationEventPublisher events,
      Clock clock) {
    this.rules = rules;
    this.classifier = classifier;
    this.assessments = assessments;
    this.incidents = incidents;
    this.resources = resources;
    this.properties = properties;
    this.identity = identity;
    this.care = care;
    this.audit = audit;
    this.events = events;
    this.clock = clock;
  }

  @Override
  @Transactional
  public RiskAssessment assess(SafetyInput input) {
    Instant now = clock.instant();
    RuleLayer.Result ruled = rules.evaluate(input.text(), input.language());

    RiskLevel classifierLevel = null;
    Double confidence = null;
    Set<String> categories = new LinkedHashSet<>(ruled.categories());
    boolean degraded = false;
    try {
      RiskClassifier.Classification classified =
          classifier.classify(input.text(), input.language());
      classifierLevel = classified.level();
      confidence = classified.confidence();
      categories.addAll(classified.categories());
    } catch (RuntimeException e) {
      // Never the text or the exception message: either could carry what the patient wrote (N7).
      log.warn(
          "Risk classifier unavailable for a {} assessment; using the rule layer alone ({})",
          input.source(),
          e.getClass().getSimpleName());
      degraded = true;
    }

    RiskLevel level = ruled.level().max(classifierLevel);
    AssessmentRecord record =
        assessments.save(
            new AssessmentRecord(
                input.source(),
                input.sourceRef(),
                input.patientId(),
                level,
                ruled.level(),
                classifierLevel,
                List.copyOf(categories),
                confidence,
                degraded,
                rules.version(),
                now));

    SafetyProperties.Action action = properties.actionFor(level);
    boolean blocking = input.source().isBlocking();
    // Fail closed: on an AI path, not knowing is treated like knowing it is serious.
    boolean blockAi = blocking && (action.blockAi() || degraded);

    SafetyIncident incident = null;
    if (action.openIncident()) {
      incident =
          incidents.save(
              new SafetyIncident(
                  input.patientId(),
                  record.getId(),
                  SafetyIncident.Kind.RISK,
                  level,
                  action.urgent(),
                  input.source(),
                  input.sourceRef(),
                  now));
    } else if (blocking && degraded) {
      incident =
          incidents.save(
              new SafetyIncident(
                  input.patientId(),
                  record.getId(),
                  SafetyIncident.Kind.SAFETY_DEGRADED,
                  level,
                  false,
                  input.source(),
                  input.sourceRef(),
                  now));
    }

    List<RiskAssessment.CrisisContact> contacts =
        action.showResources() || blockAi
            ? resources.contactsFor(countryOf(input.patientId()), input.language())
            : List.of();

    escalate(input, level, action, incident, now);

    audit.record(
        new AuditEntry(
            "SAFETY_ASSESSED_" + level.name(),
            "RISK_ASSESSMENT",
            record.getId().toString(),
            input.patientId(),
            degraded ? AuditOutcome.FAILURE : AuditOutcome.SUCCESS));

    return new RiskAssessment(
        record.getId(),
        level,
        List.copyOf(categories),
        blockAi,
        degraded,
        contacts,
        incident == null ? null : incident.getId());
  }

  @Override
  @Transactional(readOnly = true)
  public boolean hasOpenIncident(UUID patientId) {
    return incidents.existsByPatientIdAndStatusNot(patientId, SafetyIncident.Status.RESOLVED);
  }

  /** Tells whoever the policy says should be told, identifiers only. */
  private void escalate(
      SafetyInput input,
      RiskLevel level,
      SafetyProperties.Action action,
      SafetyIncident incident,
      Instant now) {

    if (!action.notifyTherapist() && incident == null) {
      return;
    }
    boolean journalWithheld =
        input.source() == SafetySource.JOURNAL && !properties.notifyTherapistForJournal();
    UUID therapistId =
        care.activeRelationshipOf(input.patientId())
            .map(CareApi.Relationship::therapistId)
            .orElse(null);

    events.publishEvent(
        new SafetyEscalated(
            input.patientId(),
            therapistId,
            level,
            input.source(),
            action.notifyTherapist() && !journalWithheld && therapistId != null,
            action.urgent(),
            incident == null ? null : incident.getId(),
            now));
  }

  private String countryOf(UUID patientId) {
    return identity
        .findAccount(patientId)
        .map(UserAccount::country)
        .filter(country -> country != null && !country.isBlank())
        .orElse(properties.defaultCountry());
  }
}
