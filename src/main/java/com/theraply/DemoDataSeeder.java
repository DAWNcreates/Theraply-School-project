package com.theraply;

import com.theraply.admin.application.VerificationService;
import com.theraply.care.application.CareRelationshipService;
import com.theraply.content.application.ContentService;
import com.theraply.content.domain.ContentItem;
import com.theraply.identity.ConsentType;
import com.theraply.identity.application.ConsentService;
import com.theraply.identity.application.RegistrationService;
import com.theraply.identity.domain.User;
import com.theraply.messaging.MessageType;
import com.theraply.messaging.application.ConversationService;
import com.theraply.messaging.application.MessageService;
import com.theraply.patients.OnboardingStep;
import com.theraply.patients.application.OnboardingService;
import com.theraply.shared.config.NonProductionComponent;
import com.theraply.shared.security.Role;
import com.theraply.shared.vocabulary.Vocabularies.AgeRange;
import com.theraply.shared.vocabulary.Vocabularies.Approach;
import com.theraply.shared.vocabulary.Vocabularies.Concern;
import com.theraply.shared.vocabulary.Vocabularies.Gender;
import com.theraply.shared.vocabulary.Vocabularies.PreferenceStrength;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import com.theraply.shared.vocabulary.Vocabularies.TherapyGoal;
import com.theraply.therapists.VerificationStatus;
import com.theraply.therapists.application.TherapistProfileService;
import com.theraply.wellbeing.application.CheckInService;
import com.theraply.wellbeing.application.GoalService;
import com.theraply.wellbeing.application.JournalService;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Populates a demo database with a plausible, entirely synthetic platform (section 7).
 *
 * <p>It lives in the application's root package rather than in a module because it is composition,
 * not domain: it drives a dozen modules' services to build a coherent story, and making it a module
 * would either break the module graph or force every service it needs into a public API that only a
 * demo wants.
 *
 * <p>Three properties it holds to:
 *
 * <ul>
 *   <li><b>Obviously fake.</b> Every name is a label rather than a person ("Dr Demo Sixteen"),
 *       every address is {@code @example.test}, and journal and message text is bland on purpose.
 *       No sentence here should ever be mistaken for something a real patient wrote, and none of it
 *       describes a real clinical situation;
 *   <li><b>deterministic</b>, from a fixed seed, so a demo shows the same platform twice;
 *   <li><b>idempotent</b>: it checks whether it has already run and does nothing if it has.
 * </ul>
 *
 * <p>Enabled only by {@code theraply.demo.seeding-enabled}, which {@code ProductionSafetyGuard}
 * refuses to start production with.
 */
@Component
@ConditionalOnProperty(name = "theraply.demo.seeding-enabled", havingValue = "true")
public class DemoDataSeeder implements NonProductionComponent {

  private static final Logger log = LoggerFactory.getLogger(DemoDataSeeder.class);

  /** The password for every demo account. Documented in the README, demo profile only. */
  public static final String DEMO_PASSWORD = "demo-password-not-a-secret";

  private static final long SEED = 20260101L;
  private static final int THERAPISTS = 15;
  private static final int PATIENTS = 40;
  private static final int CHECK_IN_DAYS = 60;

  private static final List<String> LANGUAGES = List.of("en", "fr");
  private static final List<String> TOPICS =
      List.of("sleep", "anxiety", "stress", "relationships", "self-care");

  private final RegistrationService registration;
  private final ConsentService consents;
  private final TherapistProfileService therapistProfiles;
  private final VerificationService verification;
  private final CareRelationshipService care;
  private final ConversationService conversations;
  private final MessageService messages;
  private final CheckInService checkIns;
  private final JournalService journal;
  private final GoalService goals;
  private final OnboardingService onboarding;
  private final ContentService content;
  private final DemoShowcase showcase;
  private final JdbcClient jdbc;
  private final Clock clock;

  DemoDataSeeder(
      RegistrationService registration,
      ConsentService consents,
      TherapistProfileService therapistProfiles,
      VerificationService verification,
      CareRelationshipService care,
      ConversationService conversations,
      MessageService messages,
      CheckInService checkIns,
      JournalService journal,
      GoalService goals,
      OnboardingService onboarding,
      ContentService content,
      DemoShowcase showcase,
      JdbcClient jdbc,
      Clock clock) {
    this.registration = registration;
    this.consents = consents;
    this.therapistProfiles = therapistProfiles;
    this.verification = verification;
    this.care = care;
    this.conversations = conversations;
    this.messages = messages;
    this.checkIns = checkIns;
    this.journal = journal;
    this.goals = goals;
    this.onboarding = onboarding;
    this.content = content;
    this.showcase = showcase;
    this.jdbc = jdbc;
    this.clock = clock;
  }

  /** True when a previous run already seeded this database. */
  public boolean alreadySeeded() {
    Integer seeded =
        jdbc.sql("select count(*) from users where email like 'demo-therapist-%@example.test'")
            .query(Integer.class)
            .single();
    return seeded != null && seeded > 0;
  }

  /**
   * Seeds everything, or does nothing if it has run before.
   *
   * @return a short description of what exists now
   */
  public String seed() {
    if (alreadySeeded()) {
      // A database seeded before the showcase existed still gets it.
      return showcase.present()
          ? "Demo data is already present; nothing was changed."
          : showcase.build();
    }
    Random random = new Random(SEED);
    Instant now = clock.instant();

    UUID adminId = admin();
    List<UUID> therapistIds = therapists(random, adminId);
    int patients = patients(random, therapistIds, now);
    int library = library(adminId, random);

    log.info(
        "Demo data seeded: {} therapists, {} patients, {} library items",
        therapistIds.size(),
        patients,
        library);
    String story = showcase.build();
    return "Seeded %d therapists, %d patients and %d library items. %s"
        .formatted(therapistIds.size(), patients, library, story);
  }

  /** Removes every demo account and everything that hangs off it, then seeds again. */
  @Transactional
  public String clear() {
    // The showcase writes rows keyed on demo accounts that have no foreign key to them, and its
    // templates are what mark it as built; both go first, or a reset would skip the showcase.
    jdbc.sql(
            """
            delete from therapy_session where therapist_id in
              (select id from users where email like 'demo-%@example.test')
            """)
        .update();
    jdbc.sql(
            """
            delete from appointment where therapist_id in
              (select id from users where email like 'demo-%@example.test')
            """)
        .update();
    jdbc.sql(
            """
            delete from worksheet_assignment where template_id in
              (select id from worksheet_template where code in
                 ('DEMO_THOUGHT_RECORD', 'DEMO_WEEKLY_REFLECTION', 'DEMO_SLEEP_DIARY'))
            """)
        .update();
    jdbc.sql(
            """
            delete from worksheet_template
             where code in ('DEMO_THOUGHT_RECORD', 'DEMO_WEEKLY_REFLECTION', 'DEMO_SLEEP_DIARY')
            """)
        .update();
    jdbc.sql(
            """
            delete from users where email like 'demo-%@example.test'
            """)
        .update();
    log.info("Demo accounts removed");
    return "cleared";
  }

  /**
   * Clears and seeds again.
   *
   * <p>Not one transaction: seeding drives services that publish events, and every listener wants a
   * connection of its own. Holding a single transaction open across the whole run starves the pool
   * it is competing with.
   */
  public String reset() {
    clear();
    return seed();
  }

  // --- the people ---

  /**
   * The administrator who reviews the seeded therapists.
   *
   * <p>Not created here: an ADMIN account cannot be registered through the public path, and adding
   * a second way to mint one for the sake of a demo would be the wrong kind of convenience. The
   * demo profile bootstraps one through {@code theraply.identity.bootstrap-admin}, and this finds
   * it.
   */
  private UUID admin() {
    return jdbc.sql("select id from users where role = 'ADMIN' order by created_at limit 1")
        .query(UUID.class)
        .optional()
        .orElseThrow(
            () ->
                new IllegalStateException(
                    "Demo seeding needs an administrator: configure "
                        + "theraply.identity.bootstrap-admin (see application-demo.yml)"));
  }

  private List<UUID> therapists(Random random, UUID adminId) {
    List<UUID> ids = new ArrayList<>();
    for (int i = 1; i <= THERAPISTS; i++) {
      User user =
          register(
              "demo-therapist-%02d@example.test".formatted(i),
              Role.THERAPIST,
              LocalDate.of(1980, 1, 1).plusDays(i * 97L));
      UUID id = user.getId();
      ids.add(id);

      therapistProfiles.updatePresentation(
          id,
          new TherapistProfileService.PresentationUpdate(
              "Dr Demo " + numberWord(i),
              "A synthetic profile for the demo platform. Works with "
                  + TOPICS.get(i % TOPICS.size())
                  + " and "
                  + TOPICS.get((i + 1) % TOPICS.size())
                  + ".",
              null,
              3 + (i % 20),
              Gender.values()[i % Gender.values().length],
              // EnumSet, not Set.of: the rotation lands on the first value every so often, and
              // Set.of refuses a duplicate.
              java.util.EnumSet.of(Concern.ANXIETY, Concern.values()[i % Concern.values().length]),
              java.util.EnumSet.of(Approach.CBT, Approach.values()[i % Approach.values().length]),
              i % 3 == 0 ? Set.of("fr") : Set.of("en", "fr"),
              Set.of("Adults")));

      // A spread of verification states, including a licence that has already expired and one
      // therapist left waiting, because a demo that only shows the happy path shows nothing.
      LocalDate expiry =
          i == THERAPISTS
              ? LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC).minusDays(3)
              : LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC).plusYears(1 + (i % 3));
      therapistProfiles.updateCredentials(
          id,
          new TherapistProfileService.CredentialsUpdate(
              "DEMO-LIC-%03d".formatted(i),
              "Example Licensing Board (synthetic)",
              expiry,
              List.of(
                  new TherapistProfileService.CredentialInput(
                      "MSc Clinical Psychology (synthetic)",
                      "Example University",
                      2010 + (i % 12)))));

      if (i <= THERAPISTS - 2) {
        approve(id, adminId);
      }
    }
    return ids;
  }

  /**
   * Approves a therapist once their verification case exists.
   *
   * <p>The case is opened by the credentials event, which Modulith delivers asynchronously after
   * commit, so this waits for it rather than opening a second one — two writers on the same case is
   * an optimistic-locking conflict, and it is exactly what happened the first time this seeder ran
   * against a real database.
   */
  private void approve(UUID therapistId, UUID adminId) {
    for (int attempt = 0; attempt < 100; attempt++) {
      var open =
          verification
              .listByStatus(VerificationStatus.PENDING, therapistId, PageRequest.of(0, 1))
              .stream()
              .findFirst();
      if (open.isPresent() && open.get().getLicenseExpiresAt() != null) {
        UUID caseId = open.get().getId();
        verification.startReview(caseId, adminId);
        verification.approve(caseId, adminId, "Synthetic demo approval.");
        return;
      }
      try {
        Thread.sleep(100);
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
        return;
      }
    }
    log.warn(
        "No verification case appeared for demo therapist {}; leaving them unverified",
        therapistId);
  }

  private int patients(Random random, List<UUID> therapistIds, Instant now) {
    int seeded = 0;
    for (int i = 1; i <= PATIENTS; i++) {
      User user =
          register(
              "demo-patient-%02d@example.test".formatted(i),
              Role.PATIENT,
              LocalDate.of(1990, 1, 1).plusDays(i * 53L));
      UUID patientId = user.getId();
      seeded++;

      // Stage 1 of 4: a fresh account, and nothing else.
      if (i % 4 == 1) {
        continue;
      }

      consents.grant(patientId, ConsentType.AI_PROCESSING);
      journal.write(
          patientId,
          "A quiet day",
          "Synthetic demo entry " + i + ". Slept reasonably, walked in the afternoon.",
          5 + (i % 4),
          Set.of("demo"));
      goals.create(
          patientId,
          "Walk three times a week (demo goal)",
          pick(random, TOPICS),
          LocalDate.ofInstant(now, ZoneOffset.UTC).plusWeeks(6));

      onboard(patientId, random);

      // Stage 2: onboarded and journalling, but not yet with a therapist.
      if (i % 4 == 2) {
        continue;
      }

      for (int day = 0; day < CHECK_IN_DAYS; day += 2) {
        checkIns.record(
            patientId,
            new CheckInService.CheckInInput(
                now.minus(day, ChronoUnit.DAYS),
                3 + random.nextInt(7),
                2 + random.nextInt(7),
                2 + random.nextInt(7),
                BigDecimal.valueOf(5 + random.nextInt(4)),
                3 + random.nextInt(6),
                1 + random.nextInt(5),
                random.nextInt(45),
                null));
      }

      // Stages 3 and 4: in care, and talking.
      consents.grant(patientId, ConsentType.THERAPIST_DATA_ACCESS);
      UUID therapistId = therapistIds.get(i % (therapistIds.size() - 2));
      care.start(patientId, therapistId, care.defaultScopes());

      if (i % 4 == 0) {
        conversations.forUser(patientId).stream()
            .findFirst()
            .ifPresent(
                conversation -> {
                  messages.send(
                      conversation.getId(),
                      patientId,
                      UUID.randomUUID(),
                      MessageType.TEXT,
                      "Hello — this is synthetic demo text, not something a patient wrote.",
                      null);
                  messages.send(
                      conversation.getId(),
                      therapistId,
                      UUID.randomUUID(),
                      MessageType.TEXT,
                      "And this is the therapist's synthetic reply.",
                      null);
                });
      }
    }
    return seeded;
  }

  /** Walks a patient through onboarding, which matching and care both require. */
  private void onboard(UUID patientId, Random random) {
    AgeRange age = AgeRange.values()[random.nextInt(AgeRange.values().length)];

    onboarding.saveStep(
        patientId,
        OnboardingStep.ABOUT_YOU,
        new OnboardingService.StepAnswers(
            age, null, null, null, null, null, null, null, null, null, null, null, null, null));
    onboarding.saveStep(
        patientId,
        OnboardingStep.CONCERNS,
        new OnboardingService.StepAnswers(
            null,
            java.util.EnumSet.of(Concern.ANXIETY),
            "Synthetic demo notes: sleeping better and worrying less.",
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null));
    onboarding.saveStep(
        patientId,
        OnboardingStep.GOALS,
        new OnboardingService.StepAnswers(
            null,
            null,
            null,
            java.util.EnumSet.of(TherapyGoal.values()[0]),
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null));
    onboarding.saveStep(
        patientId,
        OnboardingStep.THERAPIST_PREFERENCES,
        new OnboardingService.StepAnswers(
            null,
            null,
            null,
            null,
            null,
            null,
            Set.of("en", "fr"),
            PreferenceStrength.PREFER,
            java.util.EnumSet.of(Approach.CBT),
            null,
            null,
            null,
            null,
            null));
    onboarding.saveStep(
        patientId,
        OnboardingStep.SESSION_PREFERENCES,
        new OnboardingService.StepAnswers(
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            java.util.EnumSet.of(SessionFormat.VIDEO),
            null,
            null,
            null,
            null));
    onboarding.complete(patientId);
  }

  // --- the library ---

  private int library(UUID authorId, Random random) {
    int created = 0;
    for (int i = 1; i <= 30; i++) {
      String language = LANGUAGES.get(i % LANGUAGES.size());
      String topic = pick(random, TOPICS);
      ContentItem item =
          content.create(
              authorId,
              ContentItem.Type.values()[i % ContentItem.Type.values().length],
              (language.equals("fr") ? "Article de démonstration " : "Demo article ")
                  + numberWord(i),
              "A synthetic library item about " + topic + ".",
              "Synthetic body text for the demo library. It is deliberately unremarkable.",
              null,
              language,
              Set.of(topic),
              5 + (i % 15),
              i % 5 == 0 ? "PREMIUM_CONTENT" : null);
      content.publish(item.getId());
      created++;
    }
    return created;
  }

  // --- helpers ---

  private User register(String email, Role role, LocalDate dateOfBirth) {
    return registration.register(
        new RegistrationService.RegistrationCommand(
            email,
            DEMO_PASSWORD,
            role,
            Locale.ENGLISH,
            ZoneId.of("Europe/Paris"),
            "FR",
            dateOfBirth,
            Set.of(ConsentType.TERMS, ConsentType.PRIVACY)));
  }

  private static String pick(Random random, List<String> options) {
    return options.get(random.nextInt(options.size()));
  }

  /** Names are numbers spelled out, so nobody mistakes a demo account for a person. */
  private static String numberWord(int value) {
    List<String> words =
        List.of(
            "Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten");
    return value < words.size() ? words.get(value) : "Number" + value;
  }
}
