package com.theraply.wellbeing.application;

import com.theraply.care.SharingScope;
import com.theraply.shared.error.BusinessRuleException;
import com.theraply.shared.error.NotFoundException;
import com.theraply.wellbeing.domain.ActivityLog;
import com.theraply.wellbeing.domain.Goal;
import com.theraply.wellbeing.domain.GoalActivity;
import com.theraply.wellbeing.domain.GoalReview;
import com.theraply.wellbeing.infra.ActivityLogRepository;
import com.theraply.wellbeing.infra.GoalActivityRepository;
import com.theraply.wellbeing.infra.GoalRepository;
import com.theraply.wellbeing.infra.GoalReviewRepository;
import com.theraply.wellbeing.infra.ProgressSeriesStore;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Goals, the activities under them, and the logs against those activities (section 5.10).
 *
 * <p>One model rather than three: a habit is an activity that recurs, progress is logs counted over
 * a window, and a goal is what they roll up to. A therapist reads through the GOALS scope and may
 * leave a review, which the patient can read — unlike a private note (N2).
 */
@Service
public class GoalService {

  private final GoalRepository goals;
  private final GoalActivityRepository activities;
  private final ActivityLogRepository logs;
  private final GoalReviewRepository reviews;
  private final ProgressSeriesStore series;
  private final SharingPolicy sharing;
  private final Clock clock;

  GoalService(
      GoalRepository goals,
      GoalActivityRepository activities,
      ActivityLogRepository logs,
      GoalReviewRepository reviews,
      ProgressSeriesStore series,
      SharingPolicy sharing,
      Clock clock) {
    this.goals = goals;
    this.activities = activities;
    this.logs = logs;
    this.reviews = reviews;
    this.series = series;
    this.sharing = sharing;
    this.clock = clock;
  }

  // --- goals ---

  @Transactional
  public Goal create(UUID patientId, String title, String category, LocalDate targetDate) {
    return goals.save(new Goal(patientId, title, category, targetDate, clock.instant()));
  }

  @Transactional
  public Goal update(
      UUID goalId, UUID patientId, String title, String category, LocalDate targetDate) {
    Goal goal = requireOwn(goalId, patientId);
    goal.update(title, category, targetDate, clock.instant());
    return goals.save(goal);
  }

  @Transactional
  public Goal changeStatus(UUID goalId, UUID patientId, Goal.Status status) {
    Goal goal = requireOwn(goalId, patientId);
    try {
      goal.changeStatus(status, clock.instant());
    } catch (IllegalStateException e) {
      throw new BusinessRuleException(
          "invalid-goal-transition", java.util.Map.of("status", goal.getStatus().name()));
    }
    return goals.save(goal);
  }

  @Transactional
  public List<Goal> list(UUID callerId, UUID patientId) {
    sharing.requireAccess(callerId, patientId, SharingScope.GOALS, "GOAL");
    return goals.findByPatientIdOrderByCreatedAtDesc(patientId);
  }

  @Transactional
  public Goal read(UUID goalId, UUID callerId) {
    Goal goal = goals.findById(goalId).orElseThrow(NotFoundException::new);
    sharing.requireAccess(callerId, goal.getPatientId(), SharingScope.GOALS, "GOAL");
    return goal;
  }

  // --- activities ---

  @Transactional
  public GoalActivity addActivity(
      UUID goalId,
      UUID patientId,
      String title,
      GoalActivity.Kind kind,
      GoalActivity.Recurrence recurrence,
      Integer targetCount) {

    requireOwn(goalId, patientId);
    try {
      return activities.save(
          new GoalActivity(goalId, title, kind, recurrence, targetCount, clock.instant()));
    } catch (IllegalArgumentException e) {
      throw new BusinessRuleException("habit-needs-recurrence");
    }
  }

  @Transactional
  public List<GoalActivity> activitiesOf(UUID goalId, UUID callerId) {
    Goal goal = read(goalId, callerId);
    return activities.findByGoalIdOrderByCreatedAtAsc(goal.getId());
  }

  /**
   * Records that an activity was done on a day. Idempotent per day: tapping the button twice is the
   * same tick, not two.
   */
  @Transactional
  public ActivityLog log(
      UUID activityId, UUID patientId, LocalDate occurredOn, boolean completed, String note) {

    GoalActivity activity = activities.findById(activityId).orElseThrow(NotFoundException::new);
    requireOwn(activity.getGoalId(), patientId);

    LocalDate day =
        occurredOn == null
            ? LocalDate.ofInstant(clock.instant(), java.time.ZoneOffset.UTC)
            : occurredOn;
    return logs.findByActivityIdAndOccurredOn(activityId, day)
        .map(
            existing -> {
              existing.update(completed, note);
              return logs.save(existing);
            })
        .orElseGet(
            () ->
                logs.save(
                    new ActivityLog(activityId, patientId, day, completed, note, clock.instant())));
  }

  @Transactional
  public List<ActivityLog> logsOf(UUID activityId, UUID callerId) {
    GoalActivity activity = activities.findById(activityId).orElseThrow(NotFoundException::new);
    read(activity.getGoalId(), callerId);
    return logs.findByActivityIdOrderByOccurredOnDesc(activityId);
  }

  // --- progress and reviews ---

  @Transactional
  public List<ProgressSeries.ActivityRollUp> progress(
      UUID goalId, UUID callerId, Instant from, Instant to) {
    read(goalId, callerId);
    return series.goalProgress(goalId, from, to);
  }

  /**
   * A therapist's feedback on a goal. Requires the GOALS scope: a therapist who cannot see the
   * goals has no business commenting on them.
   */
  @Transactional
  public GoalReview review(UUID goalId, UUID therapistId, String comment) {
    Goal goal = goals.findById(goalId).orElseThrow(NotFoundException::new);
    sharing.requireAccess(therapistId, goal.getPatientId(), SharingScope.GOALS, "GOAL_REVIEW");
    if (sharing.isOwner(therapistId, goal.getPatientId())) {
      // A patient reviewing their own goal is not a thing; this endpoint is for therapists.
      throw new NotFoundException();
    }
    return reviews.save(new GoalReview(goalId, therapistId, comment, clock.instant()));
  }

  @Transactional
  public List<GoalReview> reviewsOf(UUID goalId, UUID callerId) {
    read(goalId, callerId);
    return reviews.findByGoalIdOrderByCreatedAtDesc(goalId);
  }

  private Goal requireOwn(UUID goalId, UUID patientId) {
    return goals
        .findById(goalId)
        .filter(goal -> goal.isOwnedBy(patientId))
        .orElseThrow(NotFoundException::new);
  }
}
