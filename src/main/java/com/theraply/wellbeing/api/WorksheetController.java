package com.theraply.wellbeing.api;

import com.theraply.shared.error.NotFoundException;
import com.theraply.shared.security.CurrentUser;
import com.theraply.wellbeing.api.WellbeingDtos.AssignRequest;
import com.theraply.wellbeing.api.WellbeingDtos.AssignmentResponse;
import com.theraply.wellbeing.api.WellbeingDtos.SubmissionResponse;
import com.theraply.wellbeing.api.WellbeingDtos.SubmitRequest;
import com.theraply.wellbeing.api.WellbeingDtos.TemplateResponse;
import com.theraply.wellbeing.api.WellbeingDtos.WorksheetReviewRequest;
import com.theraply.wellbeing.api.WellbeingDtos.WorksheetReviewResponse;
import com.theraply.wellbeing.application.WorksheetService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/**
 * Worksheets: the library, assigning, submitting and reviewing (section 5.10).
 *
 * <p>The therapist assigns and reviews; the patient works and submits. Neither writes on the
 * other's behalf, and a therapist reads a submission through the WORKSHEETS scope like any other
 * wellbeing data — so a patient who stops sharing worksheets also stops sharing the ones already
 * submitted.
 */
@RestController
@RequestMapping("/api/v1/worksheets")
@PreAuthorize("hasAnyRole('PATIENT','THERAPIST')")
@Tag(name = "Worksheets")
class WorksheetController {

  private final WorksheetService worksheets;
  private final ObjectMapper mapper;

  WorksheetController(WorksheetService worksheets, ObjectMapper mapper) {
    this.worksheets = worksheets;
    this.mapper = mapper;
  }

  @GetMapping("/templates")
  @Operation(summary = "The published worksheet library for a language")
  List<TemplateResponse> templates(@RequestParam(defaultValue = "en") String language) {
    return worksheets.library(language).stream()
        .map(template -> TemplateResponse.of(template, parseFields(template.getFields())))
        .toList();
  }

  @PostMapping("/assignments")
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("hasRole('THERAPIST')")
  @Operation(summary = "Assign a worksheet to a patient in my care")
  AssignmentResponse assign(@Valid @RequestBody AssignRequest request) {
    return AssignmentResponse.of(
        worksheets.assign(
            CurrentUser.require().id(),
            request.patientId(),
            request.templateId(),
            request.dueAt()));
  }

  @GetMapping("/assignments")
  @Operation(summary = "My worksheets", description = "Assigned to me, or assigned by me.")
  List<AssignmentResponse> mine() {
    UUID userId = CurrentUser.require().id();
    boolean therapist = CurrentUser.require().role() == com.theraply.shared.security.Role.THERAPIST;

    return (therapist ? worksheets.assignedBy(userId) : worksheets.forPatient(userId, userId))
        .stream().map(AssignmentResponse::of).toList();
  }

  @GetMapping("/patients/{patientId}/assignments")
  @Operation(summary = "A patient's worksheets", description = "Requires the WORKSHEETS scope.")
  List<AssignmentResponse> forPatient(@PathVariable UUID patientId) {
    return worksheets.forPatient(CurrentUser.require().id(), patientId).stream()
        .map(AssignmentResponse::of)
        .toList();
  }

  @PostMapping("/assignments/{assignmentId}/start")
  @PreAuthorize("hasRole('PATIENT')")
  @Operation(summary = "Mark a worksheet as started")
  AssignmentResponse start(@PathVariable UUID assignmentId) {
    return AssignmentResponse.of(worksheets.start(assignmentId, CurrentUser.require().id()));
  }

  @PostMapping("/assignments/{assignmentId}/submit")
  @PreAuthorize("hasRole('PATIENT')")
  @Operation(
      summary = "Submit my answers",
      description = "Re-submitting before the review replaces them.")
  SubmissionResponse submit(
      @PathVariable UUID assignmentId, @Valid @RequestBody SubmitRequest request) {

    var submission = worksheets.submit(assignmentId, CurrentUser.require().id(), request.answers());
    return new SubmissionResponse(
        submission.getAssignmentId(), request.answers(), submission.getSubmittedAt());
  }

  @GetMapping("/assignments/{assignmentId}/submission")
  @Operation(summary = "The answers", description = "The patient, or their therapist via scope.")
  SubmissionResponse submission(@PathVariable UUID assignmentId) {
    return worksheets
        .submissionOf(assignmentId, CurrentUser.require().id())
        .map(
            submission ->
                new SubmissionResponse(
                    submission.getAssignmentId(),
                    parseAnswers(submission.getAnswers()),
                    submission.getSubmittedAt()))
        .orElseThrow(NotFoundException::new);
  }

  @PostMapping("/assignments/{assignmentId}/review")
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("hasRole('THERAPIST')")
  @Operation(
      summary = "Review a submitted worksheet",
      description = "Feedback the patient reads; a private note is a separate resource (N2).")
  WorksheetReviewResponse review(
      @PathVariable UUID assignmentId, @Valid @RequestBody WorksheetReviewRequest request) {

    var review = worksheets.review(assignmentId, CurrentUser.require().id(), request.comment());
    return new WorksheetReviewResponse(
        review.getAssignmentId(), review.getComment(), review.getReviewedAt());
  }

  @GetMapping("/assignments/{assignmentId}/review")
  @Operation(summary = "The therapist's feedback")
  WorksheetReviewResponse reviewOf(@PathVariable UUID assignmentId) {
    return worksheets
        .reviewOf(assignmentId, CurrentUser.require().id())
        .map(
            review ->
                new WorksheetReviewResponse(
                    review.getAssignmentId(), review.getComment(), review.getReviewedAt()))
        .orElseThrow(NotFoundException::new);
  }

  private Object parseFields(String json) {
    return mapper.readValue(json, new TypeReference<List<Map<String, Object>>>() {});
  }

  private Map<String, String> parseAnswers(String json) {
    return mapper.readValue(json, new TypeReference<Map<String, String>>() {});
  }
}
