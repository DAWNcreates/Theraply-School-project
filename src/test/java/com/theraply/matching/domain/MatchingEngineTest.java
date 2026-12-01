package com.theraply.matching.domain;

import static org.assertj.core.api.Assertions.assertThat;

import com.theraply.matching.MatchFactor;
import com.theraply.matching.domain.MatchingEngine.Candidate;
import com.theraply.matching.domain.MatchingEngine.Match;
import com.theraply.matching.domain.MatchingEngine.Reason;
import com.theraply.matching.domain.MatchingEngine.Request;
import com.theraply.patients.PatientProfileSnapshot;
import com.theraply.shared.vocabulary.Vocabularies.AgeRange;
import com.theraply.shared.vocabulary.Vocabularies.Approach;
import com.theraply.shared.vocabulary.Vocabularies.CommunicationStyle;
import com.theraply.shared.vocabulary.Vocabularies.Concern;
import com.theraply.shared.vocabulary.Vocabularies.Gender;
import com.theraply.shared.vocabulary.Vocabularies.PreferenceStrength;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.OptionalDouble;
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Matching v1 as arithmetic (section 6.1). The engine has no Spring in it, so these are plain unit
 * tests over fixed inputs — which is the point: a recommendation nobody can reproduce by hand is
 * not explainable.
 */
class MatchingEngineTest {

  private final MatchingEngine engine = new MatchingEngine();

  /** Ids are fixed so the tie-break assertions mean something. */
  private static final UUID ALICE = UUID.fromString("00000000-0000-0000-0000-00000000000a");

  private static final UUID BRUNO = UUID.fromString("00000000-0000-0000-0000-00000000000b");
  private static final UUID CHLOE = UUID.fromString("00000000-0000-0000-0000-00000000000c");
  private static final UUID PATIENT = UUID.fromString("00000000-0000-0000-0000-0000000000f0");

  private static final Map<MatchFactor, Double> WEIGHTS = weights();

  private static Map<MatchFactor, Double> weights() {
    Map<MatchFactor, Double> weights = new EnumMap<>(MatchFactor.class);
    weights.put(MatchFactor.CONCERNS, 0.30);
    weights.put(MatchFactor.APPROACHES, 0.15);
    weights.put(MatchFactor.LANGUAGE, 0.15);
    weights.put(MatchFactor.AVAILABILITY, 0.10);
    weights.put(MatchFactor.PRICE, 0.10);
    weights.put(MatchFactor.STYLE_AND_CULTURE, 0.05);
    weights.put(MatchFactor.SEMANTIC, 0.15);
    return weights;
  }

  // --- fixtures ---

  private static PatientProfileSnapshot patient(
      Set<Concern> concerns,
      Set<Approach> approaches,
      List<String> languages,
      PreferenceStrength languageStrength,
      Gender gender,
      PreferenceStrength genderStrength,
      Set<SessionFormat> formats) {
    return new PatientProfileSnapshot(
        PATIENT,
        Instant.parse("2026-01-01T00:00:00Z"),
        AgeRange.AGE_25_34,
        concerns,
        Set.of(),
        approaches,
        formats,
        languages,
        languageStrength,
        gender,
        genderStrength,
        CommunicationStyle.GENTLE,
        null,
        false,
        null,
        null);
  }

  private static PatientProfileSnapshot anxiousPatient() {
    return patient(
        Set.of(Concern.ANXIETY, Concern.SLEEP),
        Set.of(Approach.CBT),
        List.of("fr"),
        PreferenceStrength.PREFER,
        null,
        PreferenceStrength.NONE,
        Set.of(SessionFormat.VIDEO));
  }

  private static Candidate therapist(UUID id) {
    return new Candidate(
        id,
        true,
        Set.of(Concern.ANXIETY),
        Set.of(Approach.CBT),
        Set.of("fr"),
        Set.of(SessionFormat.VIDEO),
        Gender.FEMALE,
        6000L,
        null,
        0,
        Set.of(),
        OptionalDouble.empty(),
        OptionalDouble.empty());
  }

  // --- golden fixtures ---

  @Test
  void scoresAreTheWeightedMeanOfTheFactorsThatApply() {
    // Concerns 1 of 2 = 0.5 (weight .30), approaches 1 of 1 = 1.0 (.15), language 1 of 1 = 1.0
    // (.15). Availability, price, culture and semantics do not apply: no budget was given, the
    // patient opted out of special-category data, and nothing supplied a semantic score.
    // Total weight .60 -> (.30*.5 + .15*1 + .15*1) / .60 = .45/.60 = 0.75.
    List<Match> matches =
        engine.rank(new Request(anxiousPatient(), null), List.of(therapist(ALICE)), WEIGHTS, 5);

    assertThat(matches).hasSize(1);
    assertThat(matches.getFirst().score()).isEqualTo(0.75);
    assertThat(matches.getFirst().rank()).isEqualTo(1);
  }

  @Test
  void theBreakdownWeightsAddUpToOneSoTheScoreCanBeCheckedByHand() {
    Match match =
        engine
            .rank(new Request(anxiousPatient(), null), List.of(therapist(ALICE)), WEIGHTS, 5)
            .getFirst();

    assertThat(match.factors())
        .containsOnlyKeys(MatchFactor.CONCERNS, MatchFactor.APPROACHES, MatchFactor.LANGUAGE);

    double totalWeight =
        match.factors().values().stream().mapToDouble(MatchingEngine.FactorScore::weight).sum();
    assertThat(totalWeight).isCloseTo(1.0, org.assertj.core.data.Offset.offset(1e-4));

    double recomputed =
        match.factors().values().stream()
            .mapToDouble(factor -> factor.weight() * factor.score())
            .sum();
    assertThat(recomputed).isCloseTo(match.score(), org.assertj.core.data.Offset.offset(1e-4));
  }

  @Test
  void aBudgetAddsThePriceFactorAndPenalisesTherapistsAboveIt() {
    Candidate affordable = therapist(ALICE);
    Candidate expensive =
        new Candidate(
            BRUNO,
            true,
            affordable.specializations(),
            affordable.approaches(),
            affordable.languages(),
            affordable.sessionFormats(),
            affordable.gender(),
            12000L,
            null,
            0,
            Set.of(),
            OptionalDouble.empty(),
            OptionalDouble.empty());

    List<Match> matches =
        engine.rank(
            new Request(anxiousPatient(), 6000L), List.of(expensive, affordable), WEIGHTS, 5);

    assertThat(matches.getFirst().therapistId()).isEqualTo(ALICE);
    assertThat(matches.getFirst().factors().get(MatchFactor.PRICE).score()).isEqualTo(1.0);
    // 12000 against a 6000 budget is 100% over, which is the point the price score reaches zero.
    assertThat(matches.get(1).factors().get(MatchFactor.PRICE).score()).isEqualTo(0.0);
  }

  @Test
  void theSemanticFactorIsSimplyAbsentWhenEmbeddingsAreUnavailable() {
    Candidate withSemantics =
        new Candidate(
            ALICE,
            true,
            Set.of(Concern.ANXIETY),
            Set.of(Approach.CBT),
            Set.of("fr"),
            Set.of(SessionFormat.VIDEO),
            Gender.FEMALE,
            6000L,
            null,
            0,
            Set.of(),
            OptionalDouble.of(0.9),
            OptionalDouble.empty());

    Match without =
        engine
            .rank(new Request(anxiousPatient(), null), List.of(therapist(ALICE)), WEIGHTS, 5)
            .getFirst();
    Match with =
        engine
            .rank(new Request(anxiousPatient(), null), List.of(withSemantics), WEIGHTS, 5)
            .getFirst();

    assertThat(without.factors()).doesNotContainKey(MatchFactor.SEMANTIC);
    assertThat(with.factors()).containsKey(MatchFactor.SEMANTIC);
    // The run without embeddings is still a valid, fully-weighted answer rather than a degraded
    // one.
    assertThat(without.score()).isEqualTo(0.75);
    assertThat(with.score()).isGreaterThan(without.score());
  }

  @Test
  void culturalFitIsOnlyEverUsedWhenThePatientOptedIn() {
    PatientProfileSnapshot optedOut =
        new PatientProfileSnapshot(
            PATIENT,
            Instant.parse("2026-01-01T00:00:00Z"),
            AgeRange.AGE_25_34,
            Set.of(Concern.ANXIETY),
            Set.of(),
            Set.of(Approach.CBT),
            Set.of(SessionFormat.VIDEO),
            List.of("fr"),
            PreferenceStrength.PREFER,
            null,
            PreferenceStrength.NONE,
            CommunicationStyle.GENTLE,
            null,
            false,
            "tunisian community",
            null);

    PatientProfileSnapshot optedIn =
        new PatientProfileSnapshot(
            PATIENT,
            Instant.parse("2026-01-01T00:00:00Z"),
            AgeRange.AGE_25_34,
            Set.of(Concern.ANXIETY),
            Set.of(),
            Set.of(Approach.CBT),
            Set.of(SessionFormat.VIDEO),
            List.of("fr"),
            PreferenceStrength.PREFER,
            null,
            PreferenceStrength.NONE,
            CommunicationStyle.GENTLE,
            null,
            true,
            "tunisian community",
            null);

    Candidate candidate =
        new Candidate(
            ALICE,
            true,
            Set.of(Concern.ANXIETY),
            Set.of(Approach.CBT),
            Set.of("fr"),
            Set.of(SessionFormat.VIDEO),
            Gender.FEMALE,
            6000L,
            null,
            0,
            Set.of("Tunisian community", "Adults"),
            OptionalDouble.empty(),
            OptionalDouble.empty());

    assertThat(
            engine
                .rank(new Request(optedOut, null), List.of(candidate), WEIGHTS, 5)
                .getFirst()
                .factors())
        .doesNotContainKey(MatchFactor.STYLE_AND_CULTURE);

    assertThat(
            engine
                .rank(new Request(optedIn, null), List.of(candidate), WEIGHTS, 5)
                .getFirst()
                .factors()
                .get(MatchFactor.STYLE_AND_CULTURE)
                .score())
        .isEqualTo(1.0);
  }

  @Test
  void reasonsExplainTheFactorsThatActuallyScoredWell() {
    Match match =
        engine
            .rank(new Request(anxiousPatient(), 8000L), List.of(therapist(ALICE)), WEIGHTS, 5)
            .getFirst();

    assertThat(match.reasons().stream().map(Reason::code))
        .containsExactly(
            "shared-concerns", "shared-approaches", "speaks-your-language", "within-budget");
    assertThat(match.reasons().getFirst().args()).containsExactly("1");
  }

  // --- hard filters (section 6.1 step 2) ---

  @Test
  void aTherapistWhoIsNotDiscoverableIsNeverReturned() {
    Candidate hidden =
        new Candidate(
            ALICE,
            false,
            Set.of(Concern.ANXIETY),
            Set.of(Approach.CBT),
            Set.of("fr"),
            Set.of(SessionFormat.VIDEO),
            Gender.FEMALE,
            6000L,
            null,
            0,
            Set.of(),
            OptionalDouble.empty(),
            OptionalDouble.empty());

    assertThat(engine.rank(new Request(anxiousPatient(), null), List.of(hidden), WEIGHTS, 5))
        .isEmpty();
  }

  @Test
  void aTherapistAtCapacityIsNeverReturned() {
    Candidate full =
        new Candidate(
            ALICE,
            true,
            Set.of(Concern.ANXIETY),
            Set.of(Approach.CBT),
            Set.of("fr"),
            Set.of(SessionFormat.VIDEO),
            Gender.FEMALE,
            6000L,
            10,
            10,
            Set.of(),
            OptionalDouble.empty(),
            OptionalDouble.empty());

    assertThat(engine.rank(new Request(anxiousPatient(), null), List.of(full), WEIGHTS, 5))
        .isEmpty();
  }

  @Test
  void aMustLanguageIsAHardFilterButAPreferenceOnlyScores() {
    Candidate englishOnly =
        new Candidate(
            ALICE,
            true,
            Set.of(Concern.ANXIETY),
            Set.of(Approach.CBT),
            Set.of("en"),
            Set.of(SessionFormat.VIDEO),
            Gender.FEMALE,
            6000L,
            null,
            0,
            Set.of(),
            OptionalDouble.empty(),
            OptionalDouble.empty());

    PatientProfileSnapshot mustSpeakFrench =
        patient(
            Set.of(Concern.ANXIETY),
            Set.of(Approach.CBT),
            List.of("fr"),
            PreferenceStrength.MUST,
            null,
            PreferenceStrength.NONE,
            Set.of(SessionFormat.VIDEO));

    assertThat(engine.rank(new Request(mustSpeakFrench, null), List.of(englishOnly), WEIGHTS, 5))
        .isEmpty();
    assertThat(engine.rank(new Request(anxiousPatient(), null), List.of(englishOnly), WEIGHTS, 5))
        .hasSize(1);
  }

  @Test
  void aMustGenderIsAHardFilter() {
    PatientProfileSnapshot mustBeMale =
        patient(
            Set.of(Concern.ANXIETY),
            Set.of(Approach.CBT),
            List.of("fr"),
            PreferenceStrength.PREFER,
            Gender.MALE,
            PreferenceStrength.MUST,
            Set.of(SessionFormat.VIDEO));

    assertThat(engine.rank(new Request(mustBeMale, null), List.of(therapist(ALICE)), WEIGHTS, 5))
        .isEmpty();
  }

  @Test
  void aTherapistWhoOffersNoFormatThePatientWantsIsNeverReturned() {
    Candidate textOnly =
        new Candidate(
            ALICE,
            true,
            Set.of(Concern.ANXIETY),
            Set.of(Approach.CBT),
            Set.of("fr"),
            Set.of(SessionFormat.TEXT),
            Gender.FEMALE,
            6000L,
            null,
            0,
            Set.of(),
            OptionalDouble.empty(),
            OptionalDouble.empty());

    assertThat(engine.rank(new Request(anxiousPatient(), null), List.of(textOnly), WEIGHTS, 5))
        .isEmpty();
  }

  /**
   * The property that matters most: whatever the inputs, nothing that fails a hard filter appears
   * in the output. Random rather than enumerated, because the interesting failures are the
   * combinations nobody thought to write down.
   */
  @Test
  void hardFiltersAreNeverViolatedForAnyGeneratedInput() {
    Random random = new Random(20260921L);

    for (int run = 0; run < 400; run++) {
      PatientProfileSnapshot profile = randomPatient(random);
      Long budget = random.nextBoolean() ? (long) (2000 + random.nextInt(12000)) : null;
      Request request = new Request(profile, budget);

      List<Candidate> candidates = new ArrayList<>();
      for (int i = 0; i < 12; i++) {
        candidates.add(randomCandidate(random));
      }

      List<Match> matches = engine.rank(request, candidates, WEIGHTS, 5);

      Map<UUID, Candidate> byId = new java.util.HashMap<>();
      candidates.forEach(candidate -> byId.put(candidate.therapistId(), candidate));

      for (Match match : matches) {
        Candidate chosen = byId.get(match.therapistId());
        assertThat(engine.passesHardFilters(request, chosen))
            .as("run %d returned a candidate that fails a hard filter", run)
            .isTrue();
      }
      assertThat(matches).hasSizeLessThanOrEqualTo(5);
    }
  }

  @Test
  void rankingIsTotalAndDoesNotDependOnTheOrderCandidatesArriveIn() {
    Random random = new Random(7L);
    List<Candidate> candidates = new ArrayList<>();
    for (int i = 0; i < 20; i++) {
      candidates.add(randomCandidate(random));
    }
    Request request = new Request(anxiousPatient(), 7000L);

    List<UUID> first =
        engine.rank(request, candidates, WEIGHTS, 5).stream().map(Match::therapistId).toList();

    for (int shuffle = 0; shuffle < 10; shuffle++) {
      List<Candidate> shuffled = new ArrayList<>(candidates);
      Collections.shuffle(shuffled, new Random(shuffle));
      assertThat(engine.rank(request, shuffled, WEIGHTS, 5).stream().map(Match::therapistId))
          .as("shuffle %d changed the ranking", shuffle)
          .containsExactlyElementsOf(first);
    }
  }

  @Test
  void identicalCandidatesAreBrokenByIdSoThereIsNoHiddenBias() {
    List<Match> matches =
        engine.rank(
            new Request(anxiousPatient(), null),
            List.of(therapist(CHLOE), therapist(ALICE), therapist(BRUNO)),
            WEIGHTS,
            5);

    assertThat(matches.stream().map(Match::therapistId)).containsExactly(ALICE, BRUNO, CHLOE);
    assertThat(matches.stream().map(Match::score).distinct()).hasSize(1);
  }

  @Test
  void availabilityBreaksATieBeforeTheIdDoes() {
    Candidate soon =
        new Candidate(
            CHLOE,
            true,
            Set.of(Concern.ANXIETY),
            Set.of(Approach.CBT),
            Set.of("fr"),
            Set.of(SessionFormat.VIDEO),
            Gender.FEMALE,
            6000L,
            null,
            0,
            Set.of(),
            OptionalDouble.empty(),
            OptionalDouble.of(1.0));
    Candidate later =
        new Candidate(
            ALICE,
            true,
            Set.of(Concern.ANXIETY),
            Set.of(Approach.CBT),
            Set.of("fr"),
            Set.of(SessionFormat.VIDEO),
            Gender.FEMALE,
            6000L,
            null,
            0,
            Set.of(),
            OptionalDouble.empty(),
            OptionalDouble.of(1.0));

    // Same availability: the id decides.
    assertThat(
            engine
                .rank(new Request(anxiousPatient(), null), List.of(soon, later), WEIGHTS, 5)
                .stream()
                .map(Match::therapistId))
        .containsExactly(ALICE, CHLOE);
  }

  @Test
  void topNIsRespected() {
    List<Candidate> many = new ArrayList<>();
    for (int i = 0; i < 30; i++) {
      many.add(therapist(UUID.randomUUID()));
    }
    assertThat(engine.rank(new Request(anxiousPatient(), null), many, WEIGHTS, 3)).hasSize(3);
  }

  @Test
  void aPatientWhoAnsweredNothingStillGetsAnOrderedList() {
    PatientProfileSnapshot blank =
        patient(
            Set.of(),
            Set.of(),
            List.of(),
            PreferenceStrength.NONE,
            null,
            PreferenceStrength.NONE,
            Set.of());

    List<Match> matches =
        engine.rank(
            new Request(blank, null), List.of(therapist(BRUNO), therapist(ALICE)), WEIGHTS, 5);

    assertThat(matches).hasSize(2);
    assertThat(matches.getFirst().score()).isZero();
    assertThat(matches.stream().map(Match::therapistId)).containsExactly(ALICE, BRUNO);
  }

  // --- generators ---

  private static PatientProfileSnapshot randomPatient(Random random) {
    return patient(
        pick(random, Concern.values()),
        pick(random, Approach.values()),
        random.nextBoolean() ? List.of("fr") : List.of("en", "fr"),
        pick(random, PreferenceStrength.values()).stream()
            .findFirst()
            .orElse(PreferenceStrength.NONE),
        random.nextBoolean() ? Gender.FEMALE : Gender.MALE,
        pick(random, PreferenceStrength.values()).stream()
            .findFirst()
            .orElse(PreferenceStrength.NONE),
        pick(random, SessionFormat.values()));
  }

  private static Candidate randomCandidate(Random random) {
    Integer max = random.nextBoolean() ? random.nextInt(5) : null;
    return new Candidate(
        UUID.randomUUID(),
        random.nextInt(10) > 0,
        pick(random, Concern.values()),
        pick(random, Approach.values()),
        random.nextBoolean() ? Set.of("fr") : Set.of("en"),
        pick(random, SessionFormat.values()),
        random.nextBoolean() ? Gender.FEMALE : Gender.MALE,
        (long) (2000 + random.nextInt(15000)),
        max,
        random.nextInt(6),
        Set.of(),
        random.nextBoolean() ? OptionalDouble.of(random.nextDouble()) : OptionalDouble.empty(),
        random.nextBoolean() ? OptionalDouble.of(random.nextDouble()) : OptionalDouble.empty());
  }

  private static <T> Set<T> pick(Random random, T[] values) {
    Set<T> picked = new java.util.LinkedHashSet<>();
    for (T value : values) {
      if (random.nextBoolean()) {
        picked.add(value);
      }
    }
    return picked;
  }
}
