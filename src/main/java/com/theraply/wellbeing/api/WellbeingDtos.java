package com.theraply.wellbeing.api;

import com.theraply.wellbeing.application.ProgressSeries;
import com.theraply.wellbeing.domain.ActivityLog;
import com.theraply.wellbeing.domain.CheckIn;
import com.theraply.wellbeing.domain.Goal;
import com.theraply.wellbeing.domain.GoalActivity;
import com.theraply.wellbeing.domain.GoalReview;
import com.theraply.wellbeing.domain.JournalEntry;
import com.theraply.wellbeing.domain.WorksheetAssignment;
import com.theraply.wellbeing.domain.WorksheetTemplate;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Request and response bodies for wellbeing. */
final class WellbeingDtos {

  private WellbeingDtos() {}

  // --- journal ---

  record JournalEntryRequest(
      @Size(max = 200) String title,
      @NotBlank @Size(max = 20000) String body,
      @Min(1) @Max(10) Integer mood,
      @Size(max = 10) Set<@Size(max = 40) String> tags) {

    /** A journal body is the most private writing in the product (N7). */
    @Override
    public String toString() {
      return "JournalEntryRequest[]";
    }
  }

  @Schema(description = "A journal entry. Private unless the patient shared this specific entry.")
  record JournalEntryResponse(
      UUID entryId,
      UUID patientId,
      String title,
      String body,
      Integer mood,
      Set<String> tags,
      Instant createdAt,
      Instant updatedAt) {

    static JournalEntryResponse of(JournalEntry entry) {
      return new JournalEntryResponse(
          entry.getId(),
          entry.getPatientId(),
          entry.getTitle(),
          entry.getBody(),
          entry.getMood(),
          entry.getTags(),
          entry.getCreatedAt(),
          entry.getUpdatedAt());
    }

    @Override
    public String toString() {
      return "JournalEntryResponse[entryId=" + entryId + "]";
    }
  }

  record ShareRequest(@NotNull UUID therapistId) {}

  @Schema(description = "One entry shared with one therapist. Identifiers only, never the text.")
  record ShareResponse(UUID entryId, UUID therapistId, Instant sharedAt) {}

  // --- check-ins ---

  record CheckInRequest(
      Instant occurredAt,
      @Min(1) @Max(10) Integer mood,
      @Min(1) @Max(10) Integer anxiety,
      @Min(1) @Max(10) Integer stress,
      @Schema(description = "Hours slept, 0 to 24.") BigDecimal sleepHours,
      @Min(1) @Max(10) Integer energy,
      @Min(1) @Max(10) Integer socialActivity,
      @PositiveOrZero @Max(1440) Integer exerciseMinutes,
      @Size(max = 2000) String note) {

    @Override
    public String toString() {
      return "CheckInRequest[occurredAt=" + occurredAt + "]";
    }
  }

  record CheckInResponse(
      UUID checkInId,
      Instant occurredAt,
      Integer mood,
      Integer anxiety,
      Integer stress,
      BigDecimal sleepHours,
      Integer energy,
      Integer socialActivity,
      Integer exerciseMinutes,
      String note) {

    static CheckInResponse of(CheckIn checkIn) {
      return new CheckInResponse(
          checkIn.getId(),
          checkIn.getOccurredAt(),
          checkIn.getMood(),
          checkIn.getAnxiety(),
          checkIn.getStress(),
          checkIn.getSleepHours(),
          checkIn.getEnergy(),
          checkIn.getSocialActivity(),
          checkIn.getExerciseMinutes(),
          checkIn.getNote());
    }

    @Override
    public String toString() {
      return "CheckInResponse[checkInId=" + checkInId + "]";
    }
  }

  @Schema(
      description =
          "A bucketed series. Buckets are local days, weeks or months in the patient's own zone, "
              + "computed in SQL.")
  record SeriesResponse(
      String metric, ProgressSeries.Bucket bucket, List<ProgressSeries.Point> points) {}

  // --- goals ---

  record GoalRequest(
      @NotBlank @Size(max = 200) String title,
      @Size(max = 80) String category,
      LocalDate targetDate) {}

  record GoalStatusRequest(@NotNull Goal.Status status) {}

  record GoalResponse(
      UUID goalId,
      String title,
      String category,
      LocalDate targetDate,
      Goal.Status status,
      Instant createdAt) {

    static GoalResponse of(Goal goal) {
      return new GoalResponse(
          goal.getId(),
          goal.getTitle(),
          goal.getCategory(),
          goal.getTargetDate(),
          goal.getStatus(),
          goal.getCreatedAt());
    }
  }

  record ActivityRequest(
      @NotBlank @Size(max = 200) String title,
      @NotNull GoalActivity.Kind kind,
      GoalActivity.Recurrence recurrence,
      @Min(1) @Max(1000) Integer targetCount) {}

  record ActivityResponse(
      UUID activityId,
      String title,
      GoalActivity.Kind kind,
      GoalActivity.Recurrence recurrence,
      Integer targetCount) {

    static ActivityResponse of(GoalActivity activity) {
      return new ActivityResponse(
          activity.getId(),
          activity.getTitle(),
          activity.getKind(),
          activity.getRecurrence(),
          activity.getTargetCount());
    }
  }

  record LogRequest(LocalDate occurredOn, boolean completed, @Size(max = 500) String note) {}

  record LogResponse(UUID logId, LocalDate occurredOn, boolean completed, String note) {

    static LogResponse of(ActivityLog log) {
      return new LogResponse(log.getId(), log.getOccurredOn(), log.isCompleted(), log.getNote());
    }
  }

  record GoalReviewRequest(@NotBlank @Size(max = 4000) String comment) {}

  record GoalReviewResponse(UUID reviewId, UUID therapistId, String comment, Instant createdAt) {

    static GoalReviewResponse of(GoalReview review) {
      return new GoalReviewResponse(
          review.getId(), review.getTherapistId(), review.getComment(), review.getCreatedAt());
    }

    @Override
    public String toString() {
      return "GoalReviewResponse[reviewId=" + reviewId + "]";
    }
  }

  // --- worksheets ---

  record TemplateResponse(
      UUID templateId,
      String code,
      int version,
      String language,
      String title,
      String description,
      Object fields,
      UUID authorId) {

    static TemplateResponse of(WorksheetTemplate template, Object parsedFields) {
      return new TemplateResponse(
          template.getId(),
          template.getCode(),
          template.getVersion(),
          template.getLanguage(),
          template.getTitle(),
          template.getDescription(),
          parsedFields,
          template.getAuthorId());
    }
  }

  record AssignRequest(@NotNull UUID patientId, @NotNull UUID templateId, Instant dueAt) {}

  record AssignmentResponse(
      UUID assignmentId,
      UUID templateId,
      UUID patientId,
      UUID therapistId,
      WorksheetAssignment.Status status,
      Instant dueAt,
      Instant assignedAt) {

    static AssignmentResponse of(WorksheetAssignment assignment) {
      return new AssignmentResponse(
          assignment.getId(),
          assignment.getTemplateId(),
          assignment.getPatientId(),
          assignment.getTherapistId(),
          assignment.getStatus(),
          assignment.getDueAt(),
          assignment.getAssignedAt());
    }
  }

  record SubmitRequest(@NotNull Map<String, @Size(max = 8000) String> answers) {

    /** Worksheet answers are clinical content in the patient's own words (N7). */
    @Override
    public String toString() {
      return "SubmitRequest[fields=" + (answers == null ? 0 : answers.size()) + "]";
    }
  }

  record SubmissionResponse(UUID assignmentId, Map<String, String> answers, Instant submittedAt) {

    @Override
    public String toString() {
      return "SubmissionResponse[assignmentId=" + assignmentId + "]";
    }
  }

  record WorksheetReviewRequest(@NotBlank @Size(max = 4000) String comment) {}

  record WorksheetReviewResponse(UUID assignmentId, String comment, Instant reviewedAt) {

    @Override
    public String toString() {
      return "WorksheetReviewResponse[assignmentId=" + assignmentId + "]";
    }
  }
}
