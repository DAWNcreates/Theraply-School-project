package com.theraply.matching.api;

import com.theraply.care.SharingScope;
import com.theraply.matching.api.MatchingDtos.ChangeRequestRequest;
import com.theraply.matching.api.MatchingDtos.ChangeRequestResponse;
import com.theraply.matching.api.MatchingDtos.ChangeRequestWithRunResponse;
import com.theraply.matching.api.MatchingDtos.RunRequest;
import com.theraply.matching.api.MatchingDtos.RunResponse;
import com.theraply.matching.api.MatchingDtos.SelectTherapistRequest;
import com.theraply.matching.application.ChangeRequestService;
import com.theraply.matching.application.MatchingService;
import com.theraply.matching.domain.MatchRecord;
import com.theraply.matching.domain.TherapistChangeRequest;
import com.theraply.shared.ratelimit.RateLimited;
import com.theraply.shared.security.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Therapist recommendations and the change-therapist flow (sections 5.5, 6.1).
 *
 * <p>Patients only, throughout. A run is about one patient's profile and is readable only by them;
 * a therapist has no legitimate reason to see who else was recommended alongside them, and the
 * reason a patient gave for leaving is never exposed here at all.
 *
 * <p>Runs are rate-limited because each one scores the whole directory and, once embeddings are
 * wired up, calls a paid provider.
 */
@RestController
@RequestMapping("/api/v1/matching")
@PreAuthorize("hasRole('PATIENT')")
@Tag(name = "Matching")
class MatchingController {

  private final MatchingService matching;
  private final ChangeRequestService changeRequests;
  private final MatchPresenter presenter;

  MatchingController(
      MatchingService matching, ChangeRequestService changeRequests, MatchPresenter presenter) {
    this.matching = matching;
    this.changeRequests = changeRequests;
    this.presenter = presenter;
  }

  @PostMapping("/runs")
  @ResponseStatus(HttpStatus.CREATED)
  @RateLimited(value = "matching", scope = RateLimited.Scope.USER)
  @Operation(
      summary = "Find therapists for me",
      description =
          "Scores every discoverable therapist against the stored profile, with optional "
              + "per-run overrides. The result is a recommendation, not a clinical judgment.")
  RunResponse run(@Valid @RequestBody(required = false) RunRequest request) {
    UUID patientId = CurrentUser.require().id();
    MatchRecord.Run run = matching.run(patientId, overrides(request));
    return presenter.present(run, matching.summariesFor(run));
  }

  @GetMapping("/runs/{runId}")
  @Operation(
      summary = "A previous run",
      description = "Reproducible: the run was stored with the profile and weights it used.")
  RunResponse run(@PathVariable UUID runId) {
    MatchRecord.Run run = matching.require(runId, CurrentUser.require().id());
    return presenter.present(run, matching.summariesFor(run));
  }

  @PostMapping("/change-requests")
  @ResponseStatus(HttpStatus.CREATED)
  @RateLimited(value = "matching", scope = RateLimited.Scope.USER)
  @Operation(
      summary = "Ask to change therapist",
      description =
          "Records the request with an optional private reason and returns fresh recommendations "
              + "based on updated preferences.")
  ChangeRequestWithRunResponse openChangeRequest(
      @Valid @RequestBody(required = false) ChangeRequestRequest request) {

    UUID patientId = CurrentUser.require().id();
    String reason = request == null ? null : request.reason();
    ChangeRequestService.ChangeRequestWithRun result =
        changeRequests.open(
            patientId, reason, overrides(request == null ? null : request.preferences()));

    return new ChangeRequestWithRunResponse(
        toResponse(result.request()),
        presenter.present(result.run(), matching.summariesFor(result.run())));
  }

  @GetMapping("/change-requests")
  @Operation(summary = "My change requests")
  List<ChangeRequestResponse> changeRequests() {
    return changeRequests.historyOf(CurrentUser.require().id()).stream()
        .map(MatchingController::toResponse)
        .toList();
  }

  @PostMapping("/change-requests/{requestId}/select")
  @Operation(
      summary = "Choose the new therapist",
      description =
          "Ends the current relationship and starts the new one in a single transaction. The "
              + "previous therapist loses access to the patient's data immediately.")
  ChangeRequestResponse select(
      @PathVariable UUID requestId, @Valid @RequestBody SelectTherapistRequest request) {

    UUID patientId = CurrentUser.require().id();
    Set<SharingScope> scopes = request.scopes() == null ? null : Set.copyOf(request.scopes());
    changeRequests.select(requestId, patientId, request.therapistId(), scopes);
    return toResponse(changeRequests.require(requestId, patientId));
  }

  @DeleteMapping("/change-requests/{requestId}")
  @Operation(
      summary = "Cancel the change request",
      description = "The existing relationship is untouched.")
  ChangeRequestResponse cancel(@PathVariable UUID requestId) {
    return toResponse(changeRequests.cancel(requestId, CurrentUser.require().id()));
  }

  private static MatchingService.Overrides overrides(RunRequest request) {
    if (request == null) {
      return MatchingService.Overrides.none();
    }
    return new MatchingService.Overrides(
        request.concerns(),
        request.preferredApproaches(),
        request.preferredFormats(),
        request.preferredLanguages() == null ? null : List.copyOf(request.preferredLanguages()),
        request.languageStrength(),
        request.preferredTherapistGender(),
        request.genderStrength(),
        request.budgetMinor());
  }

  /** Includes the reason: this endpoint only ever serves the patient who wrote it. */
  private static ChangeRequestResponse toResponse(TherapistChangeRequest request) {
    return new ChangeRequestResponse(
        request.getId(),
        request.getStatus(),
        request.getMatchRunId(),
        request.getNewRelationshipId(),
        request.getCreatedAt(),
        request.getResolvedAt(),
        request.getReason());
  }
}
