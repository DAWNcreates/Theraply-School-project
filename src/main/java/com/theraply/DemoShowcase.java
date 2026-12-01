package com.theraply;

import com.theraply.admin.application.AnalyticsService;
import com.theraply.admin.application.ModerationService;
import com.theraply.admin.domain.ModerationReport;
import com.theraply.ai.application.AiSettingsService;
import com.theraply.care.SharingScope;
import com.theraply.care.application.CareRelationshipService;
import com.theraply.care.domain.CareRelationship;
import com.theraply.clinical.application.PrivateNoteService;
import com.theraply.clinical.domain.PrivateNote;
import com.theraply.identity.ConsentType;
import com.theraply.identity.application.ConsentService;
import com.theraply.messaging.ConversationStatus;
import com.theraply.messaging.MessageType;
import com.theraply.messaging.application.ConversationService;
import com.theraply.messaging.application.MessageService;
import com.theraply.messaging.domain.Conversation;
import com.theraply.scheduling.application.AvailabilityService;
import com.theraply.sessions.application.SessionService;
import com.theraply.shared.config.NonProductionComponent;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import com.theraply.therapists.application.ReviewService;
import com.theraply.therapists.application.TherapistProfileService;
import com.theraply.wellbeing.application.CheckInService;
import com.theraply.wellbeing.application.GoalService;
import com.theraply.wellbeing.application.JournalService;
import com.theraply.wellbeing.application.WorksheetService;
import com.theraply.wellbeing.domain.Goal;
import com.theraply.wellbeing.domain.GoalActivity;
import com.theraply.wellbeing.domain.WorksheetAssignment;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * A worked example on top of the demo platform: one therapist with a full caseload, and one patient
 * whose every screen has something on it.
 *
 * <p>The base seeder spreads patients thinly across fifteen therapists, which shows that the
 * platform scales and nothing else: the accounts a demo actually signs in with ({@code
 * demo-therapist-01}, {@code demo-patient-04}) were not even connected. This builds a story around
 * exactly those two — weeks of sessions, summaries, private notes, worksheets, goals, journal
 * entries and messages — and gives each other patient in the caseload a check-in pattern chosen to
 * trip one attention rule, so every flag in the workspace has a real cause behind it.
 *
 * <p>How history is made: everything that carries text goes through the owning module's service, so
 * it is encrypted, audited and announced exactly as in real use. Only timestamps are then moved
 * into the past with SQL, because services stamp everything with the clock. Past appointments and
 * sessions (which hold no text) are written directly, since no service will book a time that has
 * already gone.
 *
 * <p>The same rules as the seeder: obviously synthetic text, deterministic, and idempotent — the
 * {@link #MARKER} template says the showcase already exists.
 */
@Component
@ConditionalOnProperty(name = "theraply.demo.seeding-enabled", havingValue = "true")
public class DemoShowcase implements NonProductionComponent {

  private static final Logger log = LoggerFactory.getLogger(DemoShowcase.class);

  /** The worksheet template whose presence means the showcase has been built. */
  static final String MARKER = "DEMO_THOUGHT_RECORD";

  private static final ZoneId PARIS = ZoneId.of("Europe/Paris");
  private static final String THERAPIST = "demo-therapist-01@example.test";
  private static final String STAR = "demo-patient-04@example.test";

  /** The rest of the caseload, each with the check-in pattern that gives them their flag. */
  private static final Map<String, Pattern> CASELOAD = new LinkedHashMap<>();

  static {
    CASELOAD.put("demo-patient-03@example.test", Pattern.STEADY);
    CASELOAD.put("demo-patient-07@example.test", Pattern.DECLINING);
    CASELOAD.put("demo-patient-08@example.test", Pattern.STOPPED);
    CASELOAD.put("demo-patient-11@example.test", Pattern.VOLATILE);
    CASELOAD.put("demo-patient-12@example.test", Pattern.SLOW_RISE);
  }

  enum Pattern {
    IMPROVING,
    STEADY,
    DECLINING,
    STOPPED,
    VOLATILE,
    SLOW_RISE
  }

  private final CareRelationshipService care;
  private final ConsentService consents;
  private final CheckInService checkIns;
  private final JournalService journal;
  private final GoalService goals;
  private final WorksheetService worksheets;
  private final SessionService sessions;
  private final PrivateNoteService notes;
  private final ConversationService conversations;
  private final MessageService messages;
  private final ReviewService reviews;
  private final ModerationService moderation;
  private final AvailabilityService availability;
  private final TherapistProfileService therapistProfiles;
  private final AiSettingsService aiSettings;
  private final AnalyticsService analytics;
  private final JdbcClient jdbc;
  private final Clock clock;

  DemoShowcase(
      CareRelationshipService care,
      ConsentService consents,
      CheckInService checkIns,
      JournalService journal,
      GoalService goals,
      WorksheetService worksheets,
      SessionService sessions,
      PrivateNoteService notes,
      ConversationService conversations,
      MessageService messages,
      ReviewService reviews,
      ModerationService moderation,
      AvailabilityService availability,
      TherapistProfileService therapistProfiles,
      AiSettingsService aiSettings,
      AnalyticsService analytics,
      JdbcClient jdbc,
      Clock clock) {
    this.care = care;
    this.consents = consents;
    this.checkIns = checkIns;
    this.journal = journal;
    this.goals = goals;
    this.worksheets = worksheets;
    this.sessions = sessions;
    this.notes = notes;
    this.conversations = conversations;
    this.messages = messages;
    this.reviews = reviews;
    this.moderation = moderation;
    this.availability = availability;
    this.therapistProfiles = therapistProfiles;
    this.aiSettings = aiSettings;
    this.analytics = analytics;
    this.jdbc = jdbc;
    this.clock = clock;
  }

  /** True once the showcase has been built in this database. */
  public boolean present() {
    Integer found =
        jdbc.sql("select count(*) from worksheet_template where code = ?")
            .param(MARKER)
            .query(Integer.class)
            .single();
    return found != null && found > 0;
  }

  /**
   * Builds the showcase, or does nothing if it exists.
   *
   * @return what happened, in a sentence
   */
  public String build() {
    if (present()) {
      return "The showcase is already present.";
    }
    Optional<UUID> therapistId = userId(THERAPIST);
    Optional<UUID> starId = userId(STAR);
    if (therapistId.isEmpty() || starId.isEmpty()) {
      return "The showcase needs the base demo data; seed it first.";
    }
    UUID therapist = therapistId.get();
    UUID star = starId.get();
    Random random = new Random(20260401L);

    Map<UUID, Pattern> caseload = new LinkedHashMap<>();
    caseload.put(star, Pattern.IMPROVING);
    CASELOAD.forEach((email, pattern) -> userId(email).ifPresent(id -> caseload.put(id, pattern)));

    practice(therapist);
    for (UUID patient : caseload.keySet()) {
      bringIntoCare(patient, therapist);
    }
    List<UUID> templates = templates();

    for (Map.Entry<UUID, Pattern> entry : caseload.entrySet()) {
      checkInHistory(entry.getKey(), entry.getValue(), random);
    }
    starJournal(star, therapist);
    starGoals(star, therapist, random);
    worksheetsFor(star, therapist, templates, caseload);
    sessionHistory(star, therapist, caseload);
    conversationsFor(star, therapist, caseload);
    reviewsAndReports(star, therapist, caseload);
    backdateAccounts(therapist, caseload);
    analyticsHistory();

    log.info("Demo showcase built around {} and {}", THERAPIST, STAR);
    return "Showcase built: %s with %d patients, centred on %s."
        .formatted(THERAPIST, caseload.size(), STAR);
  }

  // --- the therapist's practice ---

  private void practice(UUID therapist) {
    therapistProfiles.replaceSessionTypes(
        therapist,
        List.of(
            new TherapistProfileService.SessionTypeInput(SessionFormat.VIDEO, 50, 7000, "EUR"),
            new TherapistProfileService.SessionTypeInput(SessionFormat.AUDIO, 50, 6000, "EUR"),
            new TherapistProfileService.SessionTypeInput(SessionFormat.TEXT, 30, 4000, "EUR")));

    Set<SessionFormat> spoken = EnumSet.of(SessionFormat.VIDEO, SessionFormat.AUDIO);
    List<AvailabilityService.RuleInput> rules = new ArrayList<>();
    for (DayOfWeek day : EnumSet.range(DayOfWeek.MONDAY, DayOfWeek.FRIDAY)) {
      rules.add(rule(day, LocalTime.of(9, 0), LocalTime.of(12, 0), spoken));
      if (day != DayOfWeek.FRIDAY) {
        rules.add(rule(day, LocalTime.of(14, 0), LocalTime.of(18, 0), spoken));
      }
    }
    rules.add(
        rule(
            DayOfWeek.WEDNESDAY,
            LocalTime.of(18, 0),
            LocalTime.of(20, 0),
            Set.of(SessionFormat.TEXT)));
    availability.replaceRules(therapist, rules);
    availability.updatePolicy(therapist, false, 12 * 60, 24 * 60, 2);

    Instant holidayStart = day(18, 0, 0).truncatedTo(ChronoUnit.DAYS);
    availability.addException(
        therapist,
        holidayStart,
        holidayStart.plus(Duration.ofDays(3)),
        com.theraply.scheduling.domain.AvailabilityException.Kind.BLOCK,
        "Synthetic demo: conference");
  }

  private static AvailabilityService.RuleInput rule(
      DayOfWeek day, LocalTime start, LocalTime end, Set<SessionFormat> formats) {
    return new AvailabilityService.RuleInput(day, start, end, 50, 10, formats, null, null);
  }

  /** Moves a patient into this therapist's care, sharing everything, as if it began weeks ago. */
  private void bringIntoCare(UUID patient, UUID therapist) {
    Optional<CareRelationship> active =
        care.historyOf(patient).stream().filter(CareRelationship::isActive).findFirst();
    if (active.isPresent() && active.get().getTherapistId().equals(therapist)) {
      widenScopes(active.get(), patient);
    } else {
      active.ifPresent(r -> care.end(r.getId(), patient, "DEMO_SHOWCASE"));
      consents.grant(patient, ConsentType.THERAPIST_DATA_ACCESS);
      care.start(patient, therapist, EnumSet.allOf(SharingScope.class));
    }
    consents.grant(patient, ConsentType.JOURNAL_SHARING);
    jdbc.sql(
            """
            update care_relationship set started_at = ?, created_at = ?
             where patient_id = ? and therapist_id = ? and status = 'ACTIVE'
            """)
        .param(Timestamp.from(day(52, 10, 0)))
        .param(Timestamp.from(day(52, 10, 0)))
        .param(patient)
        .param(therapist)
        .update();
  }

  private void widenScopes(CareRelationship relationship, UUID patient) {
    care.replaceScopes(relationship.getId(), patient, EnumSet.allOf(SharingScope.class));
  }

  // --- check-ins: one shape per patient ---

  private void checkInHistory(UUID patient, Pattern pattern, Random random) {
    jdbc.sql("delete from check_in where patient_id = ?").param(patient).update();
    for (int daysAgo = 59; daysAgo >= 0; daysAgo--) {
      if (pattern == Pattern.STOPPED && daysAgo < 10) {
        break;
      }
      boolean finalDays = pattern == Pattern.DECLINING && daysAgo < 6;
      if (pattern != Pattern.IMPROVING && !finalDays && random.nextInt(5) == 0) {
        continue; // People skip days.
      }
      double progress = (59 - daysAgo) / 59.0;
      double mood =
          switch (pattern) {
            case IMPROVING -> 3.5 + progress * 4.2;
            case STEADY -> 6.2;
            // Gently down for a fortnight, then a sharp drop: enough to trip the rule, which
            // compares the older half of the last four moods with the newer half.
            case DECLINING -> daysAgo > 1 ? 7.6 - Math.max(0, 14 - daysAgo) * 0.06 : 3.0;
            case STOPPED -> 5.0;
            case VOLATILE -> 5.5 + 2.6 * Math.sin(daysAgo / 2.3);
            case SLOW_RISE -> 4.5 + progress * 2.0;
          };
      // The weekend lifts most people a little.
      DayOfWeek weekday = LocalDate.ofInstant(day(daysAgo, 21, 0), PARIS).getDayOfWeek();
      if (weekday == DayOfWeek.SATURDAY || weekday == DayOfWeek.SUNDAY) {
        mood += 0.6;
      }
      mood += random.nextGaussian() * (finalDays ? 0.2 : 0.7);
      int moodScore = clamp(mood);
      int anxiety = clamp(11 - mood + random.nextGaussian() * 0.8);
      int stress = clamp(10.5 - mood + random.nextGaussian());
      double sleep = Math.max(3.5, Math.min(9.5, 4.8 + mood * 0.35 + random.nextGaussian() * 0.6));
      checkIns.record(
          patient,
          new CheckInService.CheckInInput(
              day(daysAgo, 21, random.nextInt(50)),
              moodScore,
              anxiety,
              stress,
              BigDecimal.valueOf(sleep).setScale(1, RoundingMode.HALF_UP),
              clamp(mood + random.nextGaussian() * 0.6),
              clamp(mood - 1 + random.nextGaussian()),
              Math.max(0, (int) (mood * 6 + random.nextGaussian() * 12)),
              daysAgo % 9 == 0 ? "Synthetic demo note for this day." : null));
    }
    jdbc.sql("update check_in set created_at = occurred_at where patient_id = ?")
        .param(patient)
        .update();
  }

  private static int clamp(double value) {
    return (int) Math.max(1, Math.min(10, Math.round(value)));
  }

  // --- the star patient's own writing ---

  private void starJournal(UUID star, UUID therapist) {
    aiSettings.update(star, true, true);
    // Each body uses a few words from the insight vocabulary, because that is what the offline
    // model reacts to; without them every insight is rejected as empty.
    record Entry(
        int daysAgo, String title, int mood, Set<String> tags, boolean share, String body) {}
    List<Entry> entries =
        List.of(
            new Entry(
                51,
                "First week",
                4,
                Set.of("sleep", "work"),
                false,
                "Synthetic demo entry. Felt anxious and tired. Work was a lot, and sleep was short."),
            new Entry(
                45,
                "A long Monday",
                3,
                Set.of("work"),
                true,
                "Synthetic demo entry. Overwhelmed at work and frustrated with myself by the evening."),
            new Entry(
                38,
                "Walked to the river",
                5,
                Set.of("exercise"),
                false,
                "Synthetic demo entry. Some exercise at last. Calm afterwards, still a little restless."),
            new Entry(
                31,
                "Dinner with family",
                6,
                Set.of("family"),
                false,
                "Synthetic demo entry. Dinner with family. Grateful for it, though tired by the end."),
            new Entry(
                24,
                "Tried the breathing exercise",
                6,
                Set.of("anxiety"),
                true,
                "Synthetic demo entry. Tried the breathing exercise before work. Less anxious, more calm."),
            new Entry(
                17,
                "Slept through the night",
                7,
                Set.of("sleep"),
                false,
                "Synthetic demo entry. Slept through the night for the first time in a while. Relieved and hopeful."),
            new Entry(
                12,
                "Busy but fine",
                6,
                Set.of("work"),
                false,
                "Synthetic demo entry. Busy week at work, but content with how I handled it."),
            new Entry(
                8,
                "Called an old friend",
                8,
                Set.of("friends"),
                true,
                "Synthetic demo entry. Called an old friend. Proud I did it, and grateful we talked."),
            new Entry(
                4,
                "Quiet weekend",
                7,
                Set.of("rest"),
                false,
                "Synthetic demo entry. A quiet weekend of self-care. Calm, a bit of exercise, early sleep."),
            new Entry(
                1,
                "Looking ahead",
                8,
                Set.of("goals"),
                false,
                "Synthetic demo entry. Hopeful about the next few weeks. Therapy is helping with change."));
    for (Entry e : entries) {
      UUID id = journal.write(star, e.title(), e.body(), e.mood(), e.tags()).getId();
      Instant at = day(e.daysAgo(), 22, 10);
      jdbc.sql("update journal_entry set created_at = ?, updated_at = ? where id = ?")
          .param(Timestamp.from(at))
          .param(Timestamp.from(at))
          .param(id)
          .update();
      if (e.share()) {
        journal.share(id, star, therapist);
      }
    }
    // Insights are made asynchronously and stamped when they are made; the weekly dashboard groups
    // by that stamp, so each one is moved to its entry's date once it exists.
    awaitCount(
        "select count(*) from ai_insight where patient_id = ? and status <> 'PENDING'",
        star,
        entries.size());
    jdbc.sql(
            """
            update ai_insight i
               set created_at = e.created_at
              from journal_entry e
             where e.id = i.entry_id and i.patient_id = ?
            """)
        .param(star)
        .update();
  }

  /** Waits (briefly) for asynchronous listeners to produce {@code expected} rows. */
  private void awaitCount(String sql, UUID key, int expected) {
    for (int attempt = 0; attempt < 150; attempt++) {
      Integer found = jdbc.sql(sql).param(key).query(Integer.class).single();
      if (found != null && found >= expected) {
        return;
      }
      try {
        Thread.sleep(100);
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
        return;
      }
    }
    log.warn("Demo showcase: timed out waiting for {} rows of [{}]", expected, sql);
  }

  private void starGoals(UUID star, UUID therapist, Random random) {
    LocalDate today = LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC);

    Goal sleep =
        goals.create(star, "Lights out by 23:00 on weeknights", "sleep", today.plusWeeks(4));
    Goal breathe =
        goals.create(
            star, "A few minutes of breathing practice every day", "anxiety", today.plusWeeks(8));
    Goal friend =
        goals.create(
            star, "Get back in touch with an old friend", "relationships", today.minusDays(6));
    Goal walk =
        goals.list(star, star).stream()
            .filter(g -> g.getTitle().startsWith("Walk"))
            .findFirst()
            .orElseGet(
                () ->
                    goals.create(star, "Walk three times a week", "self-care", today.plusWeeks(6)));

    habit(
        star,
        sleep,
        "Lights out by 23:00",
        GoalActivity.Recurrence.DAILY,
        5,
        35,
        0.55,
        0.9,
        random);
    habit(
        star,
        breathe,
        "Five minutes of breathing",
        GoalActivity.Recurrence.DAILY,
        7,
        28,
        0.4,
        0.85,
        random);
    habit(star, walk, "A 20 minute walk", GoalActivity.Recurrence.WEEKLY, 3, 42, 0.35, 0.6, random);

    GoalActivity message =
        goals.addActivity(
            friend.getId(), star, "Send them a message", GoalActivity.Kind.TASK, null, null);
    goals.log(message.getId(), star, today.minusDays(8), true, null);
    goals.changeStatus(friend.getId(), star, Goal.Status.ACHIEVED);

    jdbc.sql("update goal set created_at = ? where patient_id = ?")
        .param(Timestamp.from(day(48, 11, 0)))
        .param(star)
        .update();

    goals.review(
        sleep.getId(),
        therapist,
        "Synthetic demo comment: good progress on weeknights. Let us look at weekends next time.");
    goals.review(
        friend.getId(), therapist, "Synthetic demo comment: well done for taking the first step.");
  }

  /** A habit, ticked off on most days, more reliably as the weeks go on. */
  private void habit(
      UUID patient,
      Goal goal,
      String title,
      GoalActivity.Recurrence recurrence,
      int target,
      int days,
      double startRate,
      double endRate,
      Random random) {
    GoalActivity activity =
        goals.addActivity(
            goal.getId(), patient, title, GoalActivity.Kind.HABIT, recurrence, target);
    LocalDate today = LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC);
    for (int daysAgo = days; daysAgo >= 1; daysAgo--) {
      double rate = startRate + (endRate - startRate) * (days - daysAgo) / (double) days;
      if (random.nextDouble() < rate) {
        goals.log(activity.getId(), patient, today.minusDays(daysAgo), true, null);
      }
    }
  }

  // --- worksheets ---

  private List<UUID> templates() {
    List<Map<String, String>> thoughtRecord =
        List.of(
            field("situation", "Situation", "Where were you, what was happening?"),
            field("thought", "Automatic thought", "What went through your mind?"),
            field("emotion", "Emotion and intensity", "For example: worried, 7 out of 10."),
            field("evidence_for", "Evidence for the thought", ""),
            field("evidence_against", "Evidence against the thought", ""),
            field("balanced", "A more balanced thought", ""));
    List<Map<String, String>> registre =
        List.of(
            field("situation", "Situation", "Où étiez-vous, que se passait-il ?"),
            field("thought", "Pensée automatique", "Qu'est-ce qui vous est venu à l'esprit ?"),
            field("emotion", "Émotion et intensité", "Par exemple : inquiet, 7 sur 10."),
            field("balanced", "Une pensée plus équilibrée", ""));
    List<Map<String, String>> reflection =
        List.of(
            field("went_well", "What went well this week", ""),
            field("was_hard", "What was hard", ""),
            field("next_week", "One thing to try next week", ""));
    List<Map<String, String>> sleepDiary =
        List.of(
            field("bedtime", "When did you go to bed?", ""),
            field("woke", "When did you wake up?", ""),
            field("quality", "How rested did you feel, 1 to 10?", ""));

    return List.of(
        worksheets
            .createTemplate(
                null,
                MARKER,
                1,
                "en",
                "Thought record",
                "The classic CBT exercise: catch a thought, weigh it, find a fairer one.",
                thoughtRecord)
            .getId(),
        worksheets
            .createTemplate(
                null,
                MARKER,
                1,
                "fr",
                "Registre des pensées",
                "L'exercice classique de TCC : repérer une pensée et la nuancer.",
                registre)
            .getId(),
        worksheets
            .createTemplate(
                null,
                "DEMO_WEEKLY_REFLECTION",
                1,
                "en",
                "Weekly reflection",
                "Three short questions to close the week.",
                reflection)
            .getId(),
        worksheets
            .createTemplate(
                null,
                "DEMO_SLEEP_DIARY",
                1,
                "en",
                "Sleep diary",
                "A week of bedtimes and wake times, to see the pattern.",
                sleepDiary)
            .getId());
  }

  private static Map<String, String> field(String key, String label, String help) {
    Map<String, String> field = new LinkedHashMap<>();
    field.put("key", key);
    field.put("label", label);
    field.put("type", "LONG_TEXT");
    if (!help.isEmpty()) {
      field.put("help", help);
    }
    return field;
  }

  private void worksheetsFor(
      UUID star, UUID therapist, List<UUID> templates, Map<UUID, Pattern> caseload) {
    UUID thoughtRecord = templates.get(0);
    UUID reflection = templates.get(2);
    UUID sleepDiary = templates.get(3);

    // Reviewed: the full loop.
    WorksheetAssignment done = assign(therapist, star, thoughtRecord, 24, 17);
    worksheets.submit(
        done.getId(),
        star,
        Map.of(
            "situation", "Synthetic demo answer: a meeting at work.",
            "thought", "Synthetic demo answer: they will think I am not prepared.",
            "emotion", "Worried, 7 out of 10",
            "evidence_for", "Synthetic demo answer: I had less time than usual.",
            "evidence_against", "Synthetic demo answer: the last three meetings went fine.",
            "balanced", "Synthetic demo answer: I am prepared enough, and can follow up after."));
    worksheets.review(
        done.getId(),
        therapist,
        "Synthetic demo feedback: a really clear record. The balanced thought is spot on.");
    stamp(done.getId(), 24, 20, 19);

    // Submitted, waiting for the therapist.
    WorksheetAssignment waiting = assign(therapist, star, reflection, 6, -1);
    worksheets.submit(
        waiting.getId(),
        star,
        Map.of(
            "went_well", "Synthetic demo answer: slept better most nights.",
            "was_hard", "Synthetic demo answer: a stressful Thursday.",
            "next_week", "Synthetic demo answer: a walk at lunchtime."));
    stamp(waiting.getId(), 6, 2, null);

    // Overdue: assigned, never started.
    WorksheetAssignment overdue = assign(therapist, star, sleepDiary, 11, 3);
    stamp(overdue.getId(), 11, null, null);

    // The rest of the caseload gets one each, in a mix of states.
    int i = 0;
    for (UUID patient : caseload.keySet()) {
      if (patient.equals(star)) {
        continue;
      }
      WorksheetAssignment a =
          assign(therapist, patient, i % 2 == 0 ? reflection : thoughtRecord, 9, -4);
      if (i % 3 == 0) {
        worksheets.submit(
            a.getId(),
            patient,
            Map.of(
                "went_well", "Synthetic demo answer.",
                "was_hard", "Synthetic demo answer.",
                "next_week", "Synthetic demo answer."));
        stamp(a.getId(), 9, 3, null);
      } else {
        stamp(a.getId(), 9, null, null);
      }
      i++;
    }
  }

  /** Assigns with a due date {@code dueDaysAgo} in the past (negative: in the future). */
  private WorksheetAssignment assign(
      UUID therapist, UUID patient, UUID template, int assignedDaysAgo, int dueDaysAgo) {
    WorksheetAssignment assignment =
        worksheets.assign(therapist, patient, template, clock.instant().plus(Duration.ofDays(30)));
    jdbc.sql("update worksheet_assignment set assigned_at = ?, due_at = ? where id = ?")
        .param(Timestamp.from(day(assignedDaysAgo, 18, 0)))
        .param(Timestamp.from(day(dueDaysAgo, 23, 0)))
        .param(assignment.getId())
        .update();
    return assignment;
  }

  private void stamp(
      UUID assignmentId, int assignedDaysAgo, Integer submittedDaysAgo, Integer reviewedDaysAgo) {
    if (submittedDaysAgo != null) {
      jdbc.sql(
              "update worksheet_submission set submitted_at = ?, updated_at = ? where assignment_id = ?")
          .param(Timestamp.from(day(submittedDaysAgo, 20, 30)))
          .param(Timestamp.from(day(submittedDaysAgo, 20, 30)))
          .param(assignmentId)
          .update();
    }
    if (reviewedDaysAgo != null) {
      jdbc.sql("update worksheet_review set reviewed_at = ? where assignment_id = ?")
          .param(Timestamp.from(day(reviewedDaysAgo, 9, 15)))
          .param(assignmentId)
          .update();
    }
    jdbc.sql("update worksheet_assignment set updated_at = assigned_at where id = ?")
        .param(assignmentId)
        .update();
  }

  // --- sessions ---

  /**
   * Weekly sessions for the star patient and a lighter rhythm for everyone else.
   *
   * <p>Written directly: the past cannot be booked. Each completed session then gets its summary
   * and private note through the services, so that text is encrypted like any other.
   */
  private void sessionHistory(UUID star, UUID therapist, Map<UUID, Pattern> caseload) {
    // Star: six weekly sessions, one missed; two upcoming.
    String[] starOutcomes = {
      "COMPLETED", "COMPLETED", "COMPLETED", "NO_SHOW", "COMPLETED", "COMPLETED"
    };
    for (int week = 6; week >= 1; week--) {
      String outcome = starOutcomes[6 - week];
      UUID sessionId = appointment(star, therapist, day(week * 7, 10, 0), "VIDEO", outcome);
      if ("COMPLETED".equals(outcome)) {
        wrapUp(sessionId, star, therapist, week * 7, week > 1);
      }
    }
    appointment(star, therapist, day(-6, 10, 0), "VIDEO", "CONFIRMED");
    appointment(star, therapist, day(-13, 10, 0), "VIDEO", "CONFIRMED");

    // Everyone else.
    int slot = 0;
    for (Map.Entry<UUID, Pattern> entry : caseload.entrySet()) {
      UUID patient = entry.getKey();
      if (patient.equals(star)) {
        continue;
      }
      int hour = 14 + (slot % 4);
      for (int week = 4; week >= 1; week -= 2) {
        String outcome = entry.getValue() == Pattern.STOPPED && week == 2 ? "NO_SHOW" : "COMPLETED";
        UUID sessionId =
            appointment(patient, therapist, day(week * 7 + slot, hour, 0), "VIDEO", outcome);
        if ("COMPLETED".equals(outcome)) {
          wrapUp(sessionId, patient, therapist, week * 7 + slot, true);
        }
      }
      String upcoming = entry.getValue() == Pattern.VOLATILE ? "REQUESTED" : "CONFIRMED";
      appointment(
          patient,
          therapist,
          day(-(slot + 2), hour, 0),
          slot % 2 == 0 ? "VIDEO" : "AUDIO",
          upcoming);
      slot++;
    }

    // Something in the diary today, so the workspace opens on a working day.
    UUID first = caseload.keySet().stream().filter(p -> !p.equals(star)).findFirst().orElse(star);
    ZonedDateTime soon =
        ZonedDateTime.ofInstant(clock.instant(), PARIS).plusHours(2).truncatedTo(ChronoUnit.HOURS);
    if (soon.getHour() < 8 || soon.getHour() > 20) {
      soon = soon.plusDays(soon.getHour() > 20 ? 1 : 0).withHour(9);
    }
    appointment(first, therapist, soon.toInstant(), "VIDEO", "CONFIRMED");
  }

  /** One appointment and its session. Returns the session id. */
  private UUID appointment(
      UUID patient, UUID therapist, Instant startsAt, String format, String status) {
    Instant endsAt = startsAt.plus(Duration.ofMinutes(50));
    UUID appointmentId = UUID.randomUUID();
    Instant created =
        startsAt.isBefore(clock.instant()) ? startsAt.minus(Duration.ofDays(5)) : clock.instant();
    jdbc.sql(
            """
            insert into appointment (id, patient_id, therapist_id, starts_at, ends_at, patient_zone,
                                     format, status, price_minor, currency, confirmed_at,
                                     created_at, updated_at)
            values (?, ?, ?, ?, ?, 'Europe/Paris', ?, ?, ?, 'EUR', ?, ?, ?)
            """)
        .param(appointmentId)
        .param(patient)
        .param(therapist)
        .param(Timestamp.from(startsAt))
        .param(Timestamp.from(endsAt))
        .param(format)
        .param(status)
        .param("AUDIO".equals(format) ? 6000L : 7000L)
        .param("REQUESTED".equals(status) ? null : Timestamp.from(created))
        .param(Timestamp.from(created))
        .param(Timestamp.from(created))
        .update();

    String sessionStatus =
        switch (status) {
          case "COMPLETED" -> "COMPLETED";
          case "NO_SHOW" -> "MISSED";
          default -> "SCHEDULED";
        };
    boolean held = "COMPLETED".equals(status);
    UUID sessionId = UUID.randomUUID();
    jdbc.sql(
            """
            insert into therapy_session (id, appointment_id, patient_id, therapist_id, mode, status,
                                         scheduled_start, scheduled_end, started_at, ended_at,
                                         duration_seconds, created_at, updated_at)
            values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """)
        .param(sessionId)
        .param(appointmentId)
        .param(patient)
        .param(therapist)
        .param(format)
        .param(sessionStatus)
        .param(Timestamp.from(startsAt))
        .param(Timestamp.from(endsAt))
        .param(held ? Timestamp.from(startsAt.plus(Duration.ofMinutes(2))) : null)
        .param(held ? Timestamp.from(endsAt) : null)
        .param(held ? 48 * 60 : null)
        .param(Timestamp.from(created))
        .param(Timestamp.from(held ? endsAt : created))
        .update();
    return sessionId;
  }

  /**
   * The wrap-up for a completed session: summary and private note through the services, then the
   * checklist closed — except for the most recent, left open so the dashboard has one waiting.
   */
  private void wrapUp(UUID sessionId, UUID patient, UUID therapist, int daysAgo, boolean finished) {
    Instant ended = day(daysAgo, 11, 0);
    jdbc.sql(
            """
            insert into session_wrap_up (session_id, therapist_id, created_at, updated_at)
            values (?, ?, ?, ?)
            """)
        .param(sessionId)
        .param(therapist)
        .param(Timestamp.from(ended))
        .param(Timestamp.from(ended))
        .update();
    if (!finished) {
      return;
    }
    sessions.writeSummary(
        sessionId,
        therapist,
        "Synthetic demo summary. We looked back at the week, practised the breathing exercise "
            + "together and agreed one small step for the days ahead.");
    PrivateNote note =
        notes.write(
            therapist,
            patient,
            sessionId,
            "Synthetic demo private note. Engaged and reflective; continue with the current plan.");
    // The checklist hears about the note from an event, after commit. Closing the wrap-up before
    // that listener has saved would be overwritten by it.
    awaitCount(
        "select count(*) from session_wrap_up where session_id = ? and private_note_written",
        sessionId,
        1);
    Instant written = ended.plus(Duration.ofMinutes(40));
    jdbc.sql("update session_summary set created_at = ?, updated_at = ? where session_id = ?")
        .param(Timestamp.from(written))
        .param(Timestamp.from(written))
        .param(sessionId)
        .update();
    jdbc.sql("update private_note set created_at = ?, updated_at = ? where id = ?")
        .param(Timestamp.from(written))
        .param(Timestamp.from(written))
        .param(note.getId())
        .update();
    jdbc.sql(
            """
            update session_wrap_up
               set summary_written = true, private_note_written = true, goals_reviewed = true,
                   worksheet_assigned = ?, next_appointment_set = true,
                   completed_at = ?, updated_at = ?
             where session_id = ?
            """)
        .param(daysAgo % 14 == 0)
        .param(Timestamp.from(written.plus(Duration.ofMinutes(5))))
        .param(Timestamp.from(written.plus(Duration.ofMinutes(5))))
        .param(sessionId)
        .update();
  }

  // --- messages ---

  private void conversationsFor(UUID star, UUID therapist, Map<UUID, Pattern> caseload) {
    String[][] thread = {
      {"p", "Hello — synthetic demo message to start the week."},
      {"t", "Thanks for checking in. How did the breathing practice go?"},
      {"p", "Better than expected, I managed it four days out of five."},
      {"t", "That is a good run. Keep it at the same time of day if you can."},
      {"p", "Will do. Sleep has been a bit better too."},
      {"t", "Good to hear. We can look at the sleep diary on Thursday."},
      {"p", "I filled in the weekly reflection, by the way."},
      {"t", "Got it, I will read it before we meet."},
      {"p", "Synthetic demo message: is it fine to move to audio next time?"},
      {"p", "No rush on that — just a thought."},
    };
    int[] daysAgo = {20, 20, 15, 15, 9, 9, 3, 3, 1, 0};
    conversation(star, therapist).ifPresent(id -> send(id, star, therapist, thread, daysAgo, 2));

    String[][] short1 = {
      {"t", "Synthetic demo message: a reminder about Tuesday."},
      {"p", "Thanks, see you then."},
    };
    // The declining patient's last message carries the offline classifier's documented marker, so
    // the safety queue and the therapist's workspace show a real, flagged incident. The text says
    // what it is; nothing pretends to be a person in distress.
    String[][] flagged = {
      {"t", "Synthetic demo message: a reminder about Tuesday."},
      {"p", "Thanks, see you then."},
      {
        "p",
        "Synthetic demo message carrying the marker synthetic-nuance-high for the demo classifier."
      },
    };
    for (Map.Entry<UUID, Pattern> entry : caseload.entrySet()) {
      UUID patient = entry.getKey();
      if (patient.equals(star)) {
        continue;
      }
      boolean declining = entry.getValue() == Pattern.DECLINING;
      conversation(patient, therapist)
          .ifPresent(
              id ->
                  send(
                      id,
                      patient,
                      therapist,
                      declining ? flagged : short1,
                      declining ? new int[] {6, 5, 0} : new int[] {6, 5},
                      declining ? 1 : 0));
    }
  }

  private void send(
      UUID conversationId,
      UUID patient,
      UUID therapist,
      String[][] thread,
      int[] daysAgo,
      int unread) {
    for (int i = 0; i < thread.length; i++) {
      UUID sender = "p".equals(thread[i][0]) ? patient : therapist;
      UUID id = UUID.randomUUID();
      messages.send(conversationId, sender, id, MessageType.TEXT, thread[i][1], null);
      Instant at = day(daysAgo[i], 9 + i, 5 * i);
      boolean read = i < thread.length - unread;
      jdbc.sql("update message set sent_at = ?, read_at = ? where id = ?")
          .param(Timestamp.from(at))
          .param(read ? Timestamp.from(at.plus(Duration.ofMinutes(30))) : null)
          .param(id)
          .update();
    }
    jdbc.sql(
            """
            update conversation
               set last_message_at = (select max(sent_at) from message where conversation_id = ?)
             where id = ?
            """)
        .param(conversationId)
        .param(conversationId)
        .update();
  }

  /** The open conversation between these two, which care creates asynchronously. */
  private Optional<UUID> conversation(UUID patient, UUID therapist) {
    for (int attempt = 0; attempt < 100; attempt++) {
      Optional<UUID> found =
          conversations.forUser(patient).stream()
              .filter(c -> c.getTherapistId().equals(therapist))
              .filter(c -> c.getStatus() == ConversationStatus.OPEN)
              .map(Conversation::getId)
              .findFirst();
      if (found.isPresent()) {
        return found;
      }
      try {
        Thread.sleep(100);
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
        return Optional.empty();
      }
    }
    log.warn("No conversation appeared for demo patient {}", patient);
    return Optional.empty();
  }

  // --- reviews and the moderation queue ---

  private void reviewsAndReports(UUID star, UUID therapist, Map<UUID, Pattern> caseload) {
    reviews.submit(
        star, therapist, 5, "Synthetic demo review: calm, practical and easy to talk to.");
    int[] ratings = {4, 5, 3, 5, 4};
    int i = 0;
    UUID lowest = null;
    for (UUID patient : caseload.keySet()) {
      if (patient.equals(star)) {
        continue;
      }
      int rating = ratings[i++ % ratings.length];
      UUID review =
          reviews
              .submit(patient, therapist, rating, "Synthetic demo review, " + rating + " stars.")
              .getId();
      if (rating == 3) {
        lowest = review;
      }
    }
    if (lowest != null) {
      moderation.report(
          therapist,
          ModerationReport.TargetType.REVIEW,
          lowest,
          "FALSE_CLAIM",
          "Synthetic demo report: the review describes a session that did not happen.");
    }
    jdbc.sql("select id from content_item where status = 'PUBLISHED' order by created_at limit 1")
        .query(UUID.class)
        .optional()
        .ifPresent(
            item ->
                moderation.report(
                    star,
                    ModerationReport.TargetType.CONTENT,
                    item,
                    "INACCURATE",
                    "Synthetic demo report: the article's link does not work."));
  }

  // --- history for the admin's charts ---

  /** Spreads sign-ups over the last two months, so totals grow rather than appearing in a day. */
  private void backdateAccounts(UUID therapist, Map<UUID, Pattern> caseload) {
    jdbc.sql(
            """
            update users
               set created_at = now() - make_interval(days => 58 + (abs(hashtext(email)) % 4))
             where email like 'demo-therapist-%@example.test'
            """)
        .update();
    jdbc.sql(
            """
            update users
               set created_at = now() - make_interval(days => 12 + (abs(hashtext(email)) % 46))
             where email like 'demo-patient-%@example.test'
            """)
        .update();
    for (UUID patient : caseload.keySet()) {
      jdbc.sql("update users set created_at = ? where id = ?")
          .param(Timestamp.from(day(57, 9, 0)))
          .param(patient)
          .update();
    }
    jdbc.sql("update check_in set created_at = occurred_at where created_at > occurred_at")
        .update();
  }

  /** Recomputes the daily metrics for the last two months, then the retention cohorts. */
  private void analyticsHistory() {
    LocalDate today = LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC);
    for (int daysAgo = 60; daysAgo >= 0; daysAgo--) {
      analytics.computeFor(today.minusDays(daysAgo));
    }
    analytics.snapshot();
  }

  // --- helpers ---

  private Optional<UUID> userId(String email) {
    return jdbc.sql("select id from users where email = ?")
        .param(email)
        .query(UUID.class)
        .optional();
  }

  /** A local time in Paris, {@code daysAgo} days back (negative: ahead). */
  private Instant day(int daysAgo, int hour, int minute) {
    LocalDate date = LocalDate.ofInstant(clock.instant(), PARIS).minusDays(daysAgo);
    return date.atTime(Math.min(hour, 23), minute % 60).atZone(PARIS).toInstant();
  }
}
