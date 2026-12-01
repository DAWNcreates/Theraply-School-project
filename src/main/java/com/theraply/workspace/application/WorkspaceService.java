package com.theraply.workspace.application;

import com.theraply.care.CareApi;
import com.theraply.care.SharingScope;
import com.theraply.messaging.MessagingApi;
import com.theraply.safety.SafetyApi;
import com.theraply.scheduling.SchedulingApi;
import com.theraply.therapists.TherapistsApi;
import com.theraply.wellbeing.WellbeingApi;
import com.theraply.workspace.AttentionReason;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Read models for the therapist app (section 5.11).
 *
 * <p>This module owns no data. It assembles what other modules already expose, which is why the
 * scope checks here are about <em>what to include</em> rather than what to allow: each section of a
 * patient workspace is present only if the therapist holds its scope, so revoking a scope makes the
 * section disappear rather than turning it into an error.
 *
 * <p>Attention flags are rule-based and each carries its reason (never AI-inferred). The thresholds
 * are configuration and are placeholders pending clinical review.
 */
@Service
public class WorkspaceService {

  /** One patient as the caseload list shows them. */
  public record PatientSummary(
      UUID patientId,
      Instant relationshipStartedAt,
      Set<SharingScope> grantedScopes,
      List<AttentionFlag> attention) {}

  /**
   * Why this patient is flagged.
   *
   * @param detail a number or a date the reason refers to, never free text
   */
  public record AttentionFlag(AttentionReason reason, String detail) {}

  /** The therapist's dashboard. */
  public record Dashboard(
      List<SchedulingApi.AppointmentView> todaysSessions,
      List<SchedulingApi.AppointmentView> upcomingSessions,
      long unreadMessages,
      int outstandingWrapUps,
      List<PatientSummary> patientsRequiringAttention) {}

  /**
   * One patient's workspace. A null section means the therapist does not hold that scope — the
   * section is absent rather than empty, so a client can tell "not shared" from "nothing yet".
   */
  public record PatientWorkspace(
      UUID patientId,
      Set<SharingScope> grantedScopes,
      Instant relationshipStartedAt,
      List<SchedulingApi.AppointmentView> sessions,
      List<AttentionFlag> attention,
      boolean intakeVisible,
      boolean moodVisible,
      boolean goalsVisible,
      boolean worksheetsVisible,
      boolean sessionSummariesVisible) {}

  private final CareApi care;
  private final SchedulingApi scheduling;
  private final MessagingApi messaging;
  private final WellbeingApi wellbeing;
  private final TherapistsApi therapists;
  private final SafetyApi safety;
  private final AttentionRules rules;
  private final Clock clock;

  WorkspaceService(
      CareApi care,
      SchedulingApi scheduling,
      MessagingApi messaging,
      WellbeingApi wellbeing,
      TherapistsApi therapists,
      SafetyApi safety,
      AttentionRules rules,
      Clock clock) {
    this.care = care;
    this.scheduling = scheduling;
    this.messaging = messaging;
    this.wellbeing = wellbeing;
    this.therapists = therapists;
    this.safety = safety;
    this.rules = rules;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public Dashboard dashboard(UUID therapistId) {
    Instant now = clock.instant();
    Instant endOfDay = now.truncatedTo(ChronoUnit.DAYS).plus(java.time.Duration.ofDays(1));

    List<SchedulingApi.AppointmentView> today = scheduling.upcomingFor(therapistId, now, endOfDay);
    List<SchedulingApi.AppointmentView> upcoming =
        scheduling.upcomingFor(therapistId, endOfDay, endOfDay.plus(java.time.Duration.ofDays(14)));

    List<PatientSummary> needingAttention =
        caseload(therapistId).stream().filter(patient -> !patient.attention().isEmpty()).toList();

    return new Dashboard(
        today, upcoming, messaging.unreadCountFor(therapistId), 0, needingAttention);
  }

  /** Every patient this therapist is treating, with their flags. */
  @Transactional(readOnly = true)
  public List<PatientSummary> caseload(UUID therapistId) {
    List<PatientSummary> summaries = new ArrayList<>();
    for (CareApi.Relationship relationship : care.activePatientsOf(therapistId)) {
      summaries.add(
          new PatientSummary(
              relationship.patientId(),
              relationship.startedAt(),
              relationship.grantedScopes(),
              attentionFor(relationship.patientId(), therapistId)));
    }
    return List.copyOf(summaries);
  }

  /**
   * One patient's workspace, with each section present only if its scope is held.
   *
   * @throws com.theraply.shared.error.ApiException 404 when they are not this therapist's patient
   */
  @Transactional(readOnly = true)
  public PatientWorkspace patient(UUID therapistId, UUID patientId) {
    CareApi.Relationship relationship =
        care.activePatientsOf(therapistId).stream()
            .filter(found -> found.patientId().equals(patientId))
            .findFirst()
            .orElseThrow(com.theraply.shared.error.NotFoundException::new);

    Set<SharingScope> scopes = relationship.grantedScopes();
    Instant now = clock.instant();

    return new PatientWorkspace(
        patientId,
        scopes,
        relationship.startedAt(),
        scheduling.upcomingFor(
            patientId,
            now.minus(java.time.Duration.ofDays(365)),
            now.plus(java.time.Duration.ofDays(90))),
        attentionFor(patientId, therapistId),
        scopes.contains(SharingScope.INTAKE),
        scopes.contains(SharingScope.MOOD),
        scopes.contains(SharingScope.GOALS),
        scopes.contains(SharingScope.WORKSHEETS),
        scopes.contains(SharingScope.SESSION_SUMMARIES));
  }

  /**
   * Applies every rule and returns what fired, with the number or date behind it.
   *
   * <p>Rules that read wellbeing data run only when the therapist holds the relevant scope: a flag
   * derived from data the patient did not share would be a leak dressed up as a feature.
   */
  private List<AttentionFlag> attentionFor(UUID patientId, UUID therapistId) {
    List<AttentionFlag> flags = new ArrayList<>();
    Instant now = clock.instant();
    Set<SharingScope> scopes =
        care.activeRelationshipOf(patientId)
            .filter(relationship -> relationship.therapistId().equals(therapistId))
            .map(CareApi.Relationship::grantedScopes)
            .orElseGet(Set::of);

    // Not gated on a scope: a therapist must know their patient has an open safety incident
    // whatever else the patient chose to share. The flag carries no detail of what triggered it.
    if (safety.hasOpenIncident(patientId)) {
      flags.add(new AttentionFlag(AttentionReason.OPEN_SAFETY_FLAG, "OPEN"));
    }

    if (scopes.contains(SharingScope.WORKSHEETS)) {
      int overdue = wellbeing.overdueWorksheetCount(patientId);
      if (overdue > 0) {
        flags.add(new AttentionFlag(AttentionReason.OVERDUE_WORKSHEET, String.valueOf(overdue)));
      }
    }

    if (scopes.contains(SharingScope.MOOD)) {
      Optional<Instant> lastCheckIn = wellbeing.lastCheckInAt(patientId);
      if (lastCheckIn.isPresent() && lastCheckIn.get().isBefore(now.minus(rules.noCheckInFor()))) {
        flags.add(
            new AttentionFlag(AttentionReason.MISSED_CHECK_INS, lastCheckIn.get().toString()));
      }
      declineDetail(patientId)
          .ifPresent(
              drop ->
                  flags.add(
                      new AttentionFlag(
                          AttentionReason.SUSTAINED_MOOD_DECLINE, String.valueOf(drop))));
    }

    messaging
        .lastMessageAt(patientId, therapistId)
        .filter(last -> last.isBefore(now.minus(rules.noContactFor())))
        .ifPresent(
            last ->
                flags.add(new AttentionFlag(AttentionReason.NO_RECENT_CONTACT, last.toString())));

    return List.copyOf(flags);
  }

  /**
   * A sustained decline: the average of the older half of the recent moods minus the average of the
   * newer half. Comparing halves rather than first-against-last means one bad day does not trip the
   * flag and one good day does not clear it.
   *
   * @return the size of the drop when it exceeds the configured threshold
   */
  private Optional<Integer> declineDetail(UUID patientId) {
    List<Integer> moods = wellbeing.recentMoodScores(patientId, rules.moodDeclineSamples());
    if (moods.size() < rules.moodDeclineSamples()) {
      return Optional.empty();
    }
    int half = moods.size() / 2;
    // The list is newest first.
    double newer = moods.subList(0, half).stream().mapToInt(Integer::intValue).average().orElse(0);
    double older =
        moods.subList(half, moods.size()).stream().mapToInt(Integer::intValue).average().orElse(0);

    int drop = (int) Math.round(older - newer);
    return drop >= rules.moodDeclineDrop() ? Optional.of(drop) : Optional.empty();
  }
}
