package com.theraply.admin.api;

import com.theraply.admin.application.VerificationService;
import com.theraply.admin.domain.VerificationCase;
import com.theraply.shared.security.CurrentUser;
import com.theraply.therapists.VerificationStatus;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Therapist verification, administrators only. Every decision is audited (N6). */
@RestController
@RequestMapping("/api/v1/admin/therapists/verification")
@PreAuthorize("hasRole('ADMIN')")
@Validated
@Tag(name = "Admin: therapist verification")
class VerificationController {

  @Schema(description = "A verification case. Reviewer notes are internal to administrators.")
  record CaseResponse(
      UUID id,
      UUID therapistId,
      VerificationStatus status,
      LocalDate licenseExpiresAt,
      UUID reviewerId,
      String reasonCode,
      String notes,
      List<DocumentResponse> documents,
      Instant submittedAt,
      Instant decidedAt) {

    static CaseResponse of(VerificationCase source) {
      return new CaseResponse(
          source.getId(),
          source.getTherapistId(),
          source.getStatus(),
          source.getLicenseExpiresAt(),
          source.getReviewerId(),
          source.getReasonCode(),
          source.getNotes(),
          source.getDocuments().stream()
              .map(
                  document ->
                      new DocumentResponse(
                          document.getId(),
                          document.getKind(),
                          document.getMimeType(),
                          document.getSizeBytes(),
                          document.getScanStatus().name(),
                          document.getUploadedAt()))
              .toList(),
          source.getSubmittedAt(),
          source.getDecidedAt());
    }
  }

  /** Metadata only: the storage key is never exposed over the API. */
  record DocumentResponse(
      UUID id,
      String kind,
      String mimeType,
      long sizeBytes,
      String scanStatus,
      Instant uploadedAt) {}

  record DecisionRequest(@Size(max = 2000) String notes) {}

  record RejectionRequest(
      @NotBlank @Size(max = 100) String reasonCode, @Size(max = 2000) String notes) {}

  record SuspensionRequest(@NotBlank @Size(max = 100) String reasonCode) {}

  record PageResponse<T>(List<T> content, int page, int size, long totalElements, int totalPages) {

    static <T> PageResponse<T> of(Page<T> page) {
      return new PageResponse<>(
          page.getContent(),
          page.getNumber(),
          page.getSize(),
          page.getTotalElements(),
          page.getTotalPages());
    }
  }

  private final VerificationService verification;

  VerificationController(VerificationService verification) {
    this.verification = verification;
  }

  @GetMapping
  @Operation(
      summary = "List verification cases by status",
      description = "Optionally narrowed to one therapist.")
  PageResponse<CaseResponse> list(
      @RequestParam(defaultValue = "PENDING") VerificationStatus status,
      @RequestParam(required = false) UUID therapistId,
      @RequestParam(defaultValue = "0") @Min(0) int page,
      @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
    return PageResponse.of(
        verification
            .listByStatus(status, therapistId, PageRequest.of(page, size))
            .map(CaseResponse::of));
  }

  @GetMapping("/{caseId}")
  @Operation(summary = "One verification case")
  CaseResponse byId(@PathVariable UUID caseId) {
    return CaseResponse.of(verification.require(caseId));
  }

  @PostMapping("/{caseId}/start-review")
  @Operation(summary = "Take the case for review")
  CaseResponse startReview(@PathVariable UUID caseId) {
    return CaseResponse.of(verification.startReview(caseId, currentAdminId()));
  }

  @PostMapping("/{caseId}/approve")
  @Operation(
      summary = "Approve the therapist",
      description = "Refused when the licence has no date or has already expired.")
  CaseResponse approve(@PathVariable UUID caseId, @Valid @RequestBody DecisionRequest request) {
    return CaseResponse.of(verification.approve(caseId, currentAdminId(), request.notes()));
  }

  @PostMapping("/{caseId}/reject")
  @Operation(summary = "Reject the therapist with a reason code")
  CaseResponse reject(@PathVariable UUID caseId, @Valid @RequestBody RejectionRequest request) {
    return CaseResponse.of(
        verification.reject(caseId, currentAdminId(), request.reasonCode(), request.notes()));
  }

  @PostMapping("/{caseId}/suspend")
  @Operation(summary = "Suspend a verified therapist")
  CaseResponse suspend(@PathVariable UUID caseId, @Valid @RequestBody SuspensionRequest request) {
    return CaseResponse.of(verification.suspend(caseId, currentAdminId(), request.reasonCode()));
  }

  private static UUID currentAdminId() {
    return CurrentUser.require().id();
  }
}
