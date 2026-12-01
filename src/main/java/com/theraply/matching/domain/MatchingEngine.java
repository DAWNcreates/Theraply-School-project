package com.theraply.matching.domain;

import com.theraply.matching.MatchFactor;
import com.theraply.patients.PatientProfileSnapshot;
import com.theraply.shared.vocabulary.Vocabularies.Approach;
import com.theraply.shared.vocabulary.Vocabularies.Concern;
import com.theraply.shared.vocabulary.Vocabularies.Gender;
import com.theraply.shared.vocabulary.Vocabularies.PreferenceStrength;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.OptionalDouble;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;

/**
 * Matching v1: deterministic, explainable, and free of Spring so it can be tested as arithmetic
 * (section 6.1).
 *
 * <p>Two properties are load-bearing and are asserted by tests rather than left to review. Hard
 * filters are absolute — a candidate that fails one is never returned, whatever it scores. And the
 * ordering is total: equal scores are broken by availability and then by id, so the same input
 * always produces the same list. There is no popularity, recency or revenue term anywhere in here.
 *
 * <p>Factors that cannot be computed for a patient are reported as inapplicable and their weight is
 * redistributed across the rest. That is why the engine takes already-computed semantic and
 * availability values as {@link OptionalDouble}: whether an embedding model is configured, or
 * whether the patient consented to AI processing, is not a decision this class should be making.
 */
public final class MatchingEngine {

  /** Bumped whenever the scoring changes in a way that would alter a stored run's meaning. */
  public static final String ALGORITHM_VERSION = "v1";

  /** Below this a factor is not worth mentioning as a reason. */
  private static final double REASON_THRESHOLD = 0.5;

  private static final int SCORE_SCALE = 5;

  /**
   * One therapist as the engine sees them: no name, no bio, nothing that could bias a human reading
   * the code and nothing that needs to be kept in step with the therapist profile aggregate.
   *
   * @param discoverable verified, active and accepting new patients (checked again here so the
   *     filter is enforced in one place even if a caller passes a wider list)
   * @param activePatients how many patients the therapist currently has, for the capacity filter
   * @param semanticSimilarity 0..1 similarity of free-text goals to the therapist's description,
   *     empty when embeddings are unavailable or not consented to
   * @param availabilityScore 0..1, higher meaning sooner; empty until scheduling exists (Phase 4)
   */
  public record Candidate(
      UUID therapistId,
      boolean discoverable,
      Set<Concern> specializations,
      Set<Approach> approaches,
      Set<String> languages,
      Set<SessionFormat> sessionFormats,
      Gender gender,
      Long lowestPriceMinor,
      Integer maxActivePatients,
      int activePatients,
      Set<String> clientPopulations,
      OptionalDouble semanticSimilarity,
      OptionalDouble availabilityScore) {

    public Candidate {
      specializations = specializations == null ? Set.of() : Set.copyOf(specializations);
      approaches = approaches == null ? Set.of() : Set.copyOf(approaches);
      languages = languages == null ? Set.of() : Set.copyOf(languages);
      sessionFormats = sessionFormats == null ? Set.of() : Set.copyOf(sessionFormats);
      clientPopulations = clientPopulations == null ? Set.of() : Set.copyOf(clientPopulations);
      semanticSimilarity = semanticSimilarity == null ? OptionalDouble.empty() : semanticSimilarity;
      availabilityScore = availabilityScore == null ? OptionalDouble.empty() : availabilityScore;
    }

    boolean hasCapacity() {
      return maxActivePatients == null || activePatients < maxActivePatients;
    }
  }

  /**
   * What the patient asked for: their stored snapshot, plus anything they overrode on this run.
   *
   * @param budgetMinor the most they want to pay per session, in minor units; null means no budget
   *     was given and the price factor does not apply
   */
  public record Request(PatientProfileSnapshot snapshot, Long budgetMinor) {}

  /** One factor's contribution, as shown to the patient. */
  public record FactorScore(double weight, double score) {}

  /**
   * A user-facing reason, as a message code plus its arguments. Codes rather than sentences so the
   * text is translated at read time and never baked into a stored run.
   */
  public record Reason(String code, List<String> args) {

    static Reason of(String code, Object... args) {
      return new Reason(code, List.of(args).stream().map(String::valueOf).toList());
    }
  }

  /** One recommendation. {@code rank} is 1-based; 1 is the best match. */
  public record Match(
      UUID therapistId,
      int rank,
      double score,
      Map<MatchFactor, FactorScore> factors,
      List<Reason> reasons) {}

  /**
   * Scores and ranks the candidates.
   *
   * @param weights the configured weight of each factor; must sum to 1 across all factors
   * @param topN how many recommendations to return
   */
  public List<Match> rank(
      Request request, List<Candidate> candidates, Map<MatchFactor, Double> weights, int topN) {

    record Scored(Candidate candidate, double score, Map<MatchFactor, FactorScore> factors) {}

    List<Scored> scored = new ArrayList<>();
    for (Candidate candidate : candidates) {
      if (!passesHardFilters(request, candidate)) {
        continue;
      }
      Map<MatchFactor, Double> applicable = score(request, candidate);
      scored.add(
          new Scored(candidate, combine(applicable, weights), breakdown(applicable, weights)));
    }

    // Best score first; then whoever can be seen soonest; then the id, so the order is total and
    // stable rather than dependent on the order candidates arrived in.
    scored.sort(
        Comparator.comparingDouble(Scored::score)
            .reversed()
            .thenComparing(
                (Scored s) -> s.candidate().availabilityScore().orElse(-1d),
                Comparator.reverseOrder())
            .thenComparing(s -> s.candidate().therapistId()));

    List<Match> matches = new ArrayList<>();
    for (int i = 0; i < Math.min(topN, scored.size()); i++) {
      Scored s = scored.get(i);
      matches.add(
          new Match(
              s.candidate().therapistId(),
              i + 1,
              s.score(),
              s.factors(),
              reasons(request, s.candidate(), s.factors())));
    }
    return List.copyOf(matches);
  }

  /**
   * Step 2 of section 6.1. Every condition here is a veto: no weight, however large, gets a
   * candidate past it.
   */
  public boolean passesHardFilters(Request request, Candidate candidate) {
    if (!candidate.discoverable() || !candidate.hasCapacity()) {
      return false;
    }
    PatientProfileSnapshot profile = request.snapshot();

    if (profile.languageStrength() == PreferenceStrength.MUST
        && !profile.preferredLanguages().isEmpty()
        && sharedLanguages(profile.preferredLanguages(), candidate.languages()).isEmpty()) {
      return false;
    }
    if (profile.genderStrength() == PreferenceStrength.MUST
        && profile.preferredTherapistGender() != null
        && candidate.gender() != profile.preferredTherapistGender()) {
      return false;
    }
    // A therapist who does not offer any format the patient will use cannot treat them at all.
    return profile.preferredFormats().isEmpty()
        || !java.util.Collections.disjoint(profile.preferredFormats(), candidate.sessionFormats());
  }

  /** The raw 0..1 score of each factor that applies to this patient. */
  private Map<MatchFactor, Double> score(Request request, Candidate candidate) {
    PatientProfileSnapshot profile = request.snapshot();
    Map<MatchFactor, Double> scores = new EnumMap<>(MatchFactor.class);

    if (!profile.concerns().isEmpty()) {
      scores.put(
          MatchFactor.CONCERNS, overlapRatio(profile.concerns(), candidate.specializations()));
    }
    if (!profile.preferredApproaches().isEmpty()) {
      scores.put(
          MatchFactor.APPROACHES,
          overlapRatio(profile.preferredApproaches(), candidate.approaches()));
    }
    if (!profile.preferredLanguages().isEmpty()) {
      int shared = sharedLanguages(profile.preferredLanguages(), candidate.languages()).size();
      scores.put(
          MatchFactor.LANGUAGE, (double) shared / normalise(profile.preferredLanguages()).size());
    }
    candidate
        .availabilityScore()
        .ifPresent(value -> scores.put(MatchFactor.AVAILABILITY, clamp(value)));
    priceFit(request.budgetMinor(), candidate.lowestPriceMinor())
        .ifPresent(value -> scores.put(MatchFactor.PRICE, value));
    culturalFit(profile, candidate)
        .ifPresent(value -> scores.put(MatchFactor.STYLE_AND_CULTURE, value));
    candidate
        .semanticSimilarity()
        .ifPresent(value -> scores.put(MatchFactor.SEMANTIC, clamp(value)));

    return scores;
  }

  /** Weighted mean over the applicable factors only, rounded so results are reproducible. */
  private double combine(Map<MatchFactor, Double> scores, Map<MatchFactor, Double> weights) {
    double weighted = 0;
    double totalWeight = 0;
    for (Map.Entry<MatchFactor, Double> entry : scores.entrySet()) {
      double weight = weights.getOrDefault(entry.getKey(), 0d);
      weighted += weight * entry.getValue();
      totalWeight += weight;
    }
    if (totalWeight <= 0) {
      return 0d;
    }
    return BigDecimal.valueOf(weighted / totalWeight)
        .setScale(SCORE_SCALE, RoundingMode.HALF_UP)
        .doubleValue();
  }

  /**
   * The breakdown shown to the patient, carrying the <em>effective</em> weight after
   * redistribution, so the numbers a client renders add up to the score it was given.
   */
  private Map<MatchFactor, FactorScore> breakdown(
      Map<MatchFactor, Double> scores, Map<MatchFactor, Double> weights) {
    double totalWeight =
        scores.keySet().stream().mapToDouble(factor -> weights.getOrDefault(factor, 0d)).sum();

    Map<MatchFactor, FactorScore> breakdown = new EnumMap<>(MatchFactor.class);
    scores.forEach(
        (factor, score) -> {
          double effective =
              totalWeight <= 0 ? 0d : round(weights.getOrDefault(factor, 0d) / totalWeight);
          breakdown.put(factor, new FactorScore(effective, round(score)));
        });
    return breakdown;
  }

  private List<Reason> reasons(
      Request request, Candidate candidate, Map<MatchFactor, FactorScore> factors) {
    List<Reason> reasons = new ArrayList<>();
    PatientProfileSnapshot profile = request.snapshot();

    if (scoredWell(factors, MatchFactor.CONCERNS)) {
      reasons.add(
          Reason.of(
              "shared-concerns", intersection(profile.concerns(), candidate.specializations())));
    }
    if (scoredWell(factors, MatchFactor.APPROACHES)) {
      reasons.add(
          Reason.of(
              "shared-approaches",
              intersection(profile.preferredApproaches(), candidate.approaches())));
    }
    if (scoredWell(factors, MatchFactor.LANGUAGE)) {
      Set<String> shared = sharedLanguages(profile.preferredLanguages(), candidate.languages());
      reasons.add(new Reason("speaks-your-language", List.copyOf(shared)));
    }
    if (scoredWell(factors, MatchFactor.PRICE)) {
      reasons.add(Reason.of("within-budget"));
    }
    if (scoredWell(factors, MatchFactor.AVAILABILITY)) {
      reasons.add(Reason.of("available-soon"));
    }
    if (scoredWell(factors, MatchFactor.STYLE_AND_CULTURE)) {
      reasons.add(Reason.of("cultural-fit"));
    }
    if (scoredWell(factors, MatchFactor.SEMANTIC)) {
      reasons.add(Reason.of("similar-goals"));
    }
    return List.copyOf(reasons);
  }

  private static boolean scoredWell(Map<MatchFactor, FactorScore> factors, MatchFactor factor) {
    FactorScore score = factors.get(factor);
    return score != null && score.score() >= REASON_THRESHOLD;
  }

  /**
   * Full marks at or under budget, then a straight-line fall to zero at twice the budget. Linear
   * because it is explainable; nothing here pretends to know how patients actually trade off price.
   */
  private static OptionalDouble priceFit(Long budgetMinor, Long priceMinor) {
    if (budgetMinor == null || budgetMinor <= 0 || priceMinor == null) {
      return OptionalDouble.empty();
    }
    if (priceMinor <= budgetMinor) {
      return OptionalDouble.of(1d);
    }
    double over = (double) (priceMinor - budgetMinor) / budgetMinor;
    return OptionalDouble.of(Math.max(0d, 1d - over));
  }

  /**
   * Cultural fit from the patient's special-category answers, which exist only if they opted in
   * (N5). Word overlap against what the therapist says about the populations they work with and the
   * languages they speak — crude, but honest about being crude, and it never runs without consent.
   */
  private static OptionalDouble culturalFit(PatientProfileSnapshot profile, Candidate candidate) {
    if (!profile.specialCategoryOptIn()
        || profile.culturalPreferences() == null
        || profile.culturalPreferences().isBlank()) {
      return OptionalDouble.empty();
    }
    Set<String> wanted = words(profile.culturalPreferences());
    if (wanted.isEmpty()) {
      return OptionalDouble.empty();
    }
    Set<String> offered = new LinkedHashSet<>();
    candidate.clientPopulations().forEach(population -> offered.addAll(words(population)));
    candidate.languages().forEach(language -> offered.add(primaryLanguage(language)));

    long hits = wanted.stream().filter(offered::contains).count();
    return OptionalDouble.of((double) hits / wanted.size());
  }

  private static <T> double overlapRatio(Set<T> wanted, Set<T> offered) {
    if (wanted.isEmpty()) {
      return 0d;
    }
    return (double) intersection(wanted, offered) / wanted.size();
  }

  private static <T> int intersection(Set<T> wanted, Set<T> offered) {
    return (int) wanted.stream().filter(offered::contains).count();
  }

  /** Languages compare on the primary subtag, so "fr" matches "fr-CA". */
  private static Set<String> sharedLanguages(List<String> wanted, Set<String> spoken) {
    Set<String> normalisedSpoken = new LinkedHashSet<>();
    spoken.forEach(language -> normalisedSpoken.add(primaryLanguage(language)));

    Set<String> shared = new TreeSet<>();
    for (String language : normalise(wanted)) {
      if (normalisedSpoken.contains(language)) {
        shared.add(language);
      }
    }
    return shared;
  }

  private static Set<String> normalise(List<String> languages) {
    Set<String> normalised = new LinkedHashSet<>();
    languages.forEach(language -> normalised.add(primaryLanguage(language)));
    return normalised;
  }

  static String primaryLanguage(String tag) {
    String trimmed = tag.trim().toLowerCase(Locale.ROOT);
    int dash = trimmed.indexOf('-');
    return dash < 0 ? trimmed : trimmed.substring(0, dash);
  }

  private static Set<String> words(String text) {
    Set<String> words = new LinkedHashSet<>();
    for (String word : text.toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{N}]+")) {
      if (word.length() > 2) {
        words.add(word);
      }
    }
    return words;
  }

  private static double clamp(double value) {
    return Math.max(0d, Math.min(1d, value));
  }

  private static double round(double value) {
    return BigDecimal.valueOf(value).setScale(SCORE_SCALE, RoundingMode.HALF_UP).doubleValue();
  }
}
