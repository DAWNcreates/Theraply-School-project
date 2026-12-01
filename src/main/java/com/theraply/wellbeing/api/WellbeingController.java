package com.theraply.wellbeing.api;

import com.theraply.shared.security.CurrentUser;
import com.theraply.wellbeing.api.WellbeingDtos.ActivityRequest;
import com.theraply.wellbeing.api.WellbeingDtos.ActivityResponse;
import com.theraply.wellbeing.api.WellbeingDtos.CheckInRequest;
import com.theraply.wellbeing.api.WellbeingDtos.CheckInResponse;
import com.theraply.wellbeing.api.WellbeingDtos.GoalRequest;
import com.theraply.wellbeing.api.WellbeingDtos.GoalResponse;
import com.theraply.wellbeing.api.WellbeingDtos.GoalReviewRequest;
import com.theraply.wellbeing.api.WellbeingDtos.GoalReviewResponse;
import com.theraply.wellbeing.api.WellbeingDtos.GoalStatusRequest;
import com.theraply.wellbeing.api.WellbeingDtos.LogRequest;
import com.theraply.wellbeing.api.WellbeingDtos.LogResponse;
import com.theraply.wellbeing.api.WellbeingDtos.SeriesResponse;
import com.theraply.wellbeing.application.CheckInService;
import com.theraply.wellbeing.application.GoalService;
import com.theraply.wellbeing.application.ProgressSeries;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Check-ins, progress and goals (section 5.10).
 *
 * <p>Patients write their own data; therapists read it through a care scope, which {@code
 * SharingPolicy} checks and audits in one place. A therapist without the scope gets 404, not 403 —
 * that a patient records their mood is itself something to keep private.
 */
@RestController
@RequestMapping("/api/v1")
@PreAuthorize("hasAnyRole('PATIENT','THERAPIST')")
@Tag(name = "Wellbeing")
class WellbeingController {

  private final CheckInService checkIns;
  private final GoalService goals;

  WellbeingController(CheckInService checkIns, GoalService goals) {
    this.checkIns = checkIns;
    this.goals = goals;
  }

  // --- check-ins ---

  @PostMapping("/checkins")
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("hasRole('PATIENT')")
  @Operation(summary = "Record how I am doing", description = "Every metric is optional.")
  CheckInResponse record(@Valid @RequestBody CheckInRequest request) {
    return CheckInResponse.of(
        checkIns.record(
            CurrentUser.require().id(),
            new CheckInService.CheckInInput(
                request.occurredAt(),
                request.mood(),
                request.anxiety(),
                request.stress(),
                request.sleepHours(),
                request.energy(),
                request.socialActivity(),
                request.exerciseMinutes(),
                request.note())));
  }

  @GetMapping("/patients/{patientId}/checkins")
  @Operation(summary = "A patient's check-ins", description = "Mine, or a patient's via MOOD.")
  List<CheckInResponse> list(@PathVariable UUID patientId) {
    return checkIns.list(CurrentUser.require().id(), patientId).stream()
        .map(CheckInResponse::of)
        .toList();
  }

  @GetMapping("/patients/{patientId}/progress/series")
  @Operation(
      summary = "A bucketed series for one metric",
      description =
          "Bucketed in the patient's own zone so a late-evening check-in lands on the right day, "
              + "including across daylight-saving changes.")
  SeriesResponse series(
      @PathVariable UUID patientId,
      @RequestParam String metric,
      @RequestParam(defaultValue = "DAY") ProgressSeries.Bucket bucket,
      @RequestParam Instant from,
      @RequestParam Instant to) {

    return new SeriesResponse(
        metric,
        bucket,
        checkIns.series(CurrentUser.require().id(), patientId, metric, bucket, from, to));
  }

  // --- goals ---

  @PostMapping("/goals")
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("hasRole('PATIENT')")
  @Operation(summary = "Set a goal")
  GoalResponse createGoal(@Valid @RequestBody GoalRequest request) {
    return GoalResponse.of(
        goals.create(
            CurrentUser.require().id(), request.title(), request.category(), request.targetDate()));
  }

  @GetMapping("/patients/{patientId}/goals")
  @Operation(summary = "A patient's goals", description = "Mine, or a patient's via GOALS.")
  List<GoalResponse> listGoals(@PathVariable UUID patientId) {
    return goals.list(CurrentUser.require().id(), patientId).stream()
        .map(GoalResponse::of)
        .toList();
  }

  @PutMapping("/goals/{goalId}")
  @PreAuthorize("hasRole('PATIENT')")
  @Operation(summary = "Edit a goal")
  GoalResponse updateGoal(@PathVariable UUID goalId, @Valid @RequestBody GoalRequest request) {
    return GoalResponse.of(
        goals.update(
            goalId,
            CurrentUser.require().id(),
            request.title(),
            request.category(),
            request.targetDate()));
  }

  @PostMapping("/goals/{goalId}/status")
  @PreAuthorize("hasRole('PATIENT')")
  @Operation(summary = "Change a goal's status")
  GoalResponse changeStatus(
      @PathVariable UUID goalId, @Valid @RequestBody GoalStatusRequest request) {
    return GoalResponse.of(
        goals.changeStatus(goalId, CurrentUser.require().id(), request.status()));
  }

  @PostMapping("/goals/{goalId}/activities")
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("hasRole('PATIENT')")
  @Operation(
      summary = "Add a habit or task to a goal",
      description = "A habit repeats and needs a recurrence; a task is done once.")
  ActivityResponse addActivity(
      @PathVariable UUID goalId, @Valid @RequestBody ActivityRequest request) {
    return ActivityResponse.of(
        goals.addActivity(
            goalId,
            CurrentUser.require().id(),
            request.title(),
            request.kind(),
            request.recurrence(),
            request.targetCount()));
  }

  @GetMapping("/goals/{goalId}/activities")
  @Operation(summary = "The activities under a goal")
  List<ActivityResponse> activities(@PathVariable UUID goalId) {
    return goals.activitiesOf(goalId, CurrentUser.require().id()).stream()
        .map(ActivityResponse::of)
        .toList();
  }

  @PostMapping("/activities/{activityId}/logs")
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("hasRole('PATIENT')")
  @Operation(
      summary = "Tick off an activity",
      description = "One log per activity per day; ticking twice is the same tick.")
  LogResponse log(@PathVariable UUID activityId, @Valid @RequestBody LogRequest request) {
    return LogResponse.of(
        goals.log(
            activityId,
            CurrentUser.require().id(),
            request.occurredOn(),
            request.completed(),
            request.note()));
  }

  @GetMapping("/activities/{activityId}/logs")
  @Operation(summary = "The log for one activity")
  List<LogResponse> logs(@PathVariable UUID activityId) {
    return goals.logsOf(activityId, CurrentUser.require().id()).stream()
        .map(LogResponse::of)
        .toList();
  }

  @GetMapping("/goals/{goalId}/progress")
  @Operation(summary = "How the activities under a goal are going")
  List<ProgressSeries.ActivityRollUp> progress(
      @PathVariable UUID goalId, @RequestParam Instant from, @RequestParam Instant to) {
    return goals.progress(goalId, CurrentUser.require().id(), from, to);
  }

  @PostMapping("/goals/{goalId}/reviews")
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("hasRole('THERAPIST')")
  @Operation(
      summary = "Comment on a patient's goal",
      description = "Written for the patient to read; a private note is a separate resource (N2).")
  GoalReviewResponse review(
      @PathVariable UUID goalId, @Valid @RequestBody GoalReviewRequest request) {
    return GoalReviewResponse.of(
        goals.review(goalId, CurrentUser.require().id(), request.comment()));
  }

  @GetMapping("/goals/{goalId}/reviews")
  @Operation(summary = "Feedback on a goal")
  List<GoalReviewResponse> reviews(@PathVariable UUID goalId) {
    return goals.reviewsOf(goalId, CurrentUser.require().id()).stream()
        .map(GoalReviewResponse::of)
        .toList();
  }
}
