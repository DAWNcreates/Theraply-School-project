package com.theraply.wellbeing.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.care.SharingScope;
import com.theraply.shared.error.BusinessRuleException;
import com.theraply.shared.error.ForbiddenException;
import com.theraply.shared.error.NotFoundException;
import com.theraply.wellbeing.WorksheetSubmitted;
import com.theraply.wellbeing.domain.WorksheetAssignment;
import com.theraply.wellbeing.domain.WorksheetReview;
import com.theraply.wellbeing.domain.WorksheetSubmission;
import com.theraply.wellbeing.domain.WorksheetTemplate;
import com.theraply.wellbeing.infra.WorksheetAssignmentRepository;
import com.theraply.wellbeing.infra.WorksheetReviewRepository;
import com.theraply.wellbeing.infra.WorksheetSubmissionRepository;
import com.theraply.wellbeing.infra.WorksheetTemplateRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

/**
 * The worksheet lifecycle: assign, work on, submit, review (section 5.10).
 *
 * <p>Answers are encrypted as one blob and are readable by the patient who wrote them and the
 * therapist who assigned them — the latter through the WORKSHEETS scope, so a patient who stops
 * sharing worksheets stops sharing the ones already submitted too.
 */
@Service
public class WorksheetService {

  private final WorksheetTemplateRepository templates;
  private final WorksheetAssignmentRepository assignments;
  private final WorksheetSubmissionRepository submissions;
  private final WorksheetReviewRepository reviews;
  private final SharingPolicy sharing;
  private final AuditService audit;
  private final ApplicationEventPublisher events;
  private final ObjectMapper mapper;
  private final Clock clock;

  WorksheetService(
      WorksheetTemplateRepository templates,
      WorksheetAssignmentRepository assignments,
      WorksheetSubmissionRepository submissions,
      WorksheetReviewRepository reviews,
      SharingPolicy sharing,
      AuditService audit,
      ApplicationEventPublisher events,
      ObjectMapper mapper,
      Clock clock) {
    this.templates = templates;
    this.assignments = assignments;
    this.submissions = submissions;
    this.reviews = reviews;
    this.sharing = sharing;
    this.audit = audit;
    this.events = events;
    this.mapper = mapper;
    this.clock = clock;
  }

  // --- templates ---

  @Transactional(readOnly = true)
  public List<WorksheetTemplate> library(String language) {
    return templates.findByStatusAndLanguage(WorksheetTemplate.Status.PUBLISHED, language);
  }

  @Transactional
  public WorksheetTemplate createTemplate(
      UUID therapistId,
      String code,
      int version,
      String language,
      String title,
      String description,
      Object fields) {

    return templates.save(
        new WorksheetTemplate(
            code,
            version,
            language,
            title,
            description,
            mapper.writeValueAsString(fields),
            therapistId,
            WorksheetTemplate.Status.PUBLISHED,
            clock.instant()));
  }

  @Transactional(readOnly = true)
  public WorksheetTemplate requireTemplate(UUID templateId) {
    return templates.findById(templateId).orElseThrow(NotFoundException::new);
  }

  // --- assignment ---

  /**
   * A therapist assigns a worksheet to a patient in their care.
   *
   * @throws com.theraply.shared.error.ApiException 422 when the template is not published or not
   *     theirs to use
   */
  @Transactional
  public WorksheetAssignment assign(
      UUID therapistId, UUID patientId, UUID templateId, Instant dueAt) {

    if (!sharing.hasActiveRelationship(therapistId, patientId)) {
      throw new BusinessRuleException("no-care-relationship");
    }
    WorksheetTemplate template = requireTemplate(templateId);
    if (!template.isAssignable() || !template.isUsableBy(therapistId)) {
      throw new BusinessRuleException("template-not-assignable");
    }

    WorksheetAssignment assignment =
        assignments.save(
            new WorksheetAssignment(templateId, patientId, therapistId, dueAt, clock.instant()));

    audit.record(
        new AuditEntry(
            "WORKSHEET_ASSIGNED",
            "WORKSHEET_ASSIGNMENT",
            assignment.getId().toString(),
            patientId,
            AuditOutcome.SUCCESS));
    return assignment;
  }

  @Transactional
  public List<WorksheetAssignment> forPatient(UUID callerId, UUID patientId) {
    sharing.requireAccess(callerId, patientId, SharingScope.WORKSHEETS, "WORKSHEET_ASSIGNMENT");
    return assignments.findByPatientIdOrderByAssignedAtDesc(patientId);
  }

  @Transactional(readOnly = true)
  public List<WorksheetAssignment> assignedBy(UUID therapistId) {
    return assignments.findByTherapistIdOrderByAssignedAtDesc(therapistId);
  }

  /** Worksheets past their due date, for the workspace attention rules. */
  @Transactional(readOnly = true)
  public List<WorksheetAssignment> overdueFor(UUID patientId) {
    return assignments.findOverdueFor(
        patientId,
        List.of(WorksheetAssignment.Status.ASSIGNED, WorksheetAssignment.Status.IN_PROGRESS),
        clock.instant());
  }

  // --- submitting ---

  /** The patient saving their answers. Re-submitting before review replaces them. */
  @Transactional
  public WorksheetSubmission submit(
      UUID assignmentId, UUID patientId, Map<String, String> answers) {

    WorksheetAssignment assignment = requireAssignment(assignmentId, patientId);
    if (!assignment.getPatientId().equals(patientId)) {
      throw new ForbiddenException();
    }
    Instant now = clock.instant();
    String json = mapper.writeValueAsString(answers);

    WorksheetSubmission submission =
        submissions
            .findById(assignmentId)
            .map(
                existing -> {
                  existing.revise(json, now);
                  return existing;
                })
            .orElseGet(() -> new WorksheetSubmission(assignmentId, patientId, json, now));

    transition(assignment, WorksheetAssignment.Status.SUBMITTED, now);
    assignments.save(assignment);
    WorksheetSubmission saved = submissions.save(submission);

    // Identifiers only: the answers never travel in an event (N7).
    events.publishEvent(
        new WorksheetSubmitted(assignmentId, patientId, assignment.getTherapistId(), now));
    return saved;
  }

  /** Marks a worksheet as started, so a therapist can see it is being worked on. */
  @Transactional
  public WorksheetAssignment start(UUID assignmentId, UUID patientId) {
    WorksheetAssignment assignment = requireAssignment(assignmentId, patientId);
    transition(assignment, WorksheetAssignment.Status.IN_PROGRESS, clock.instant());
    return assignments.save(assignment);
  }

  @Transactional
  public Optional<WorksheetSubmission> submissionOf(UUID assignmentId, UUID callerId) {
    WorksheetAssignment assignment =
        assignments.findById(assignmentId).orElseThrow(NotFoundException::new);

    if (!assignment.getPatientId().equals(callerId)) {
      // A therapist reads a submission through the scope, like any other wellbeing data.
      sharing.requireAccess(
          callerId, assignment.getPatientId(), SharingScope.WORKSHEETS, "WORKSHEET_SUBMISSION");
    }
    return submissions.findById(assignmentId);
  }

  /** The therapist's feedback, which the patient can read. */
  @Transactional
  public WorksheetReview review(UUID assignmentId, UUID therapistId, String comment) {
    WorksheetAssignment assignment =
        assignments.findById(assignmentId).orElseThrow(NotFoundException::new);
    if (!assignment.getTherapistId().equals(therapistId)) {
      throw new NotFoundException();
    }
    Instant now = clock.instant();
    transition(assignment, WorksheetAssignment.Status.REVIEWED, now);
    assignments.save(assignment);

    audit.record(
        new AuditEntry(
            "WORKSHEET_REVIEWED",
            "WORKSHEET_ASSIGNMENT",
            assignmentId.toString(),
            assignment.getPatientId(),
            AuditOutcome.SUCCESS));
    return reviews.save(new WorksheetReview(assignmentId, therapistId, comment, now));
  }

  @Transactional
  public Optional<WorksheetReview> reviewOf(UUID assignmentId, UUID callerId) {
    WorksheetAssignment assignment =
        assignments.findById(assignmentId).orElseThrow(NotFoundException::new);
    if (!assignment.involves(callerId)) {
      throw new NotFoundException();
    }
    return reviews.findById(assignmentId);
  }

  @Transactional(readOnly = true)
  public WorksheetAssignment requireAssignment(UUID assignmentId, UUID callerId) {
    return assignments
        .findById(assignmentId)
        .filter(assignment -> assignment.involves(callerId))
        .orElseThrow(NotFoundException::new);
  }

  private void transition(
      WorksheetAssignment assignment, WorksheetAssignment.Status target, Instant now) {
    try {
      assignment.transitionTo(target, now);
    } catch (IllegalStateException e) {
      throw new BusinessRuleException(
          "invalid-worksheet-transition", Map.of("status", assignment.getStatus().name()));
    }
  }
}
