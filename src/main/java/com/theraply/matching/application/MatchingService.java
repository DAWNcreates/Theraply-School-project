package com.theraply.matching.application;

import com.theraply.ai.EmbeddingPort;
import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.care.CareApi;
import com.theraply.identity.ConsentType;
import com.theraply.identity.IdentityApi;
import com.theraply.matching.MatchFactor;
import com.theraply.matching.domain.MatchRecord;
import com.theraply.matching.domain.MatchingEngine;
import com.theraply.matching.domain.MatchingEngine.Candidate;
import com.theraply.matching.domain.MatchingEngine.Match;
import com.theraply.matching.infra.MatchRunStore;
import com.theraply.patients.PatientProfileSnapshot;
import com.theraply.patients.PatientsApi;
import com.theraply.shared.error.BusinessRuleException;
import com.theraply.shared.error.NotFoundException;
import com.theraply.shared.vocabulary.Vocabularies.Approach;
import com.theraply.shared.vocabulary.Vocabularies.Concern;
import com.theraply.shared.vocabulary.Vocabularies.Gender;
import com.theraply.shared.vocabulary.Vocabularies.PreferenceStrength;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import com.theraply.therapists.TherapistsApi;
import com.theraply.therapists.TherapistsApi.TherapistSummary;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.OptionalDouble;
import java.util.Set;
import java.util.UUID;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Runs matching for a patient and stores the result (sections 5.5, 6.1).
 *
 * <p>This layer decides <em>what</em> the engine gets to see; the engine decides how to score it.
 * In particular the semantic factor is assembled here, because whether it may run at all depends on
 * two things the engine has no business knowing: that an embedding adapter is configured, and that
 * the patient consented to AI processing (N11). When either is missing the factor is simply absent
 * and its weight goes to the others.
 */
@Service
public class MatchingService {

  /**
   * What a patient may change for one run without editing their profile. Null means "use the stored
   * answer"; an empty collection means "clear it for this run".
   */
  public record Overrides(
      Set<Concern> concerns,
      Set<Approach> preferredApproaches,
      Set<SessionFormat> preferredFormats,
      List<String> preferredLanguages,
      PreferenceStrength languageStrength,
      Gender preferredTherapistGender,
      PreferenceStrength genderStrength,
      Long budgetMinor) {

    public static Overrides none() {
      return new Overrides(null, null, null, null, null, null, null, null);
    }
  }

  private final PatientsApi patients;
  private final TherapistsApi therapists;
  private final CareApi care;
  private final IdentityApi identity;
  private final MatchRunStore runs;
  private final MatchingProperties properties;
  private final ObjectProvider<EmbeddingPort> embeddings;
  private final AuditService audit;
  private final Clock clock;
  private final MatchingEngine engine = new MatchingEngine();

  MatchingService(
      PatientsApi patients,
      TherapistsApi therapists,
      CareApi care,
      IdentityApi identity,
      MatchRunStore runs,
      MatchingProperties properties,
      ObjectProvider<EmbeddingPort> embeddings,
      AuditService audit,
      Clock clock) {
    this.patients = patients;
    this.therapists = therapists;
    this.care = care;
    this.identity = identity;
    this.runs = runs;
    this.properties = properties;
    this.embeddings = embeddings;
    this.audit = audit;
    this.clock = clock;
  }

  /**
   * Scores every discoverable therapist for this patient and stores the run.
   *
   * @throws com.theraply.shared.error.ApiException 422 when onboarding has not produced a profile
   */
  @Transactional
  public MatchRecord.Run run(UUID patientId, Overrides overrides) {
    PatientProfileSnapshot stored =
        patients
            .currentSnapshot(patientId)
            .orElseThrow(() -> new BusinessRuleException("onboarding-incomplete"));

    Overrides effective = overrides == null ? Overrides.none() : overrides;
    PatientProfileSnapshot snapshot = apply(stored, effective);
    MatchingEngine.Request request = new MatchingEngine.Request(snapshot, effective.budgetMinor());

    List<TherapistSummary> discoverable = therapists.discoverable();
    List<Candidate> candidates = toCandidates(request, discoverable);
    Map<MatchFactor, Double> weights = properties.weights();

    List<Match> matches = engine.rank(request, candidates, weights, properties.topN());
    Instant now = clock.instant();
    UUID runId =
        runs.save(patientId, snapshot, weights, MatchingEngine.ALGORITHM_VERSION, matches, now);

    audit.record(
        new AuditEntry(
            "MATCH_RUN_CREATED", "MATCH_RUN", runId.toString(), patientId, AuditOutcome.SUCCESS));

    return runs.findForPatient(runId, patientId).orElseThrow(NotFoundException::new);
  }

  /** A stored run, or 404 when it belongs to another patient (IDOR). */
  @Transactional(readOnly = true)
  public MatchRecord.Run require(UUID runId, UUID patientId) {
    return runs.findForPatient(runId, patientId).orElseThrow(NotFoundException::new);
  }

  /** Summaries for the therapists a run recommended, so the API can render names and prices. */
  @Transactional(readOnly = true)
  public Map<UUID, TherapistSummary> summariesFor(MatchRecord.Run run) {
    List<UUID> ids = run.results().stream().map(MatchRecord.Result::therapistId).toList();
    return therapists.findAllById(ids).stream()
        .collect(
            java.util.stream.Collectors.toMap(TherapistSummary::therapistId, summary -> summary));
  }

  private List<Candidate> toCandidates(
      MatchingEngine.Request request, List<TherapistSummary> discoverable) {

    Map<UUID, Double> semantic = semanticSimilarities(request.snapshot(), discoverable);

    List<Candidate> candidates = new ArrayList<>();
    for (TherapistSummary summary : discoverable) {
      candidates.add(
          new Candidate(
              summary.therapistId(),
              true,
              summary.specializations(),
              summary.approaches(),
              summary.languages(),
              summary.sessionFormats(),
              summary.gender(),
              summary.lowestPriceMinor(),
              summary.maxActivePatients(),
              care.activePatientCount(summary.therapistId()),
              Set.of(),
              optional(semantic.get(summary.therapistId())),
              // TODO(phase-4): supply "how soon is their next opening" once scheduling exists.
              // Until then the factor is inapplicable and its weight goes to the other factors.
              OptionalDouble.empty()));
    }
    return candidates;
  }

  /**
   * Cosine similarity between the patient's free-text goals and each therapist's description.
   *
   * <p>Returns nothing at all unless an adapter is configured, the patient consented to AI
   * processing, and they actually wrote something. A failure from the adapter is not allowed to
   * take the whole recommendation down: matching without the semantic factor is a worse answer,
   * while no answer is a broken feature (N13, fail-safe).
   */
  private Map<UUID, Double> semanticSimilarities(
      PatientProfileSnapshot snapshot, List<TherapistSummary> discoverable) {

    EmbeddingPort port = embeddings.getIfAvailable();
    String goals = snapshot.goalNotes();
    if (port == null
        || goals == null
        || goals.isBlank()
        || !identity.hasActiveConsent(snapshot.patientId(), ConsentType.AI_PROCESSING)) {
      return Map.of();
    }

    List<TherapistSummary> described =
        discoverable.stream().filter(s -> s.bio() != null && !s.bio().isBlank()).toList();
    if (described.isEmpty()) {
      return Map.of();
    }

    try {
      float[] goalVector = port.embed(goals);
      List<float[]> bioVectors =
          port.embedAll(described.stream().map(TherapistSummary::bio).toList());

      Map<UUID, Double> similarities = new java.util.HashMap<>();
      for (int i = 0; i < described.size() && i < bioVectors.size(); i++) {
        similarities.put(described.get(i).therapistId(), similarity(goalVector, bioVectors.get(i)));
      }
      return similarities;
    } catch (RuntimeException e) {
      // Deliberately without the text or the exception message, which could echo patient content.
      org.slf4j.LoggerFactory.getLogger(MatchingService.class)
          .warn(
              "Semantic matching factor skipped: embedding provider failed ({})",
              e.getClass().getSimpleName());
      return Map.of();
    }
  }

  /** Cosine similarity mapped from [-1, 1] onto the [0, 1] range every other factor uses. */
  private static double similarity(float[] left, float[] right) {
    if (left == null || right == null || left.length != right.length || left.length == 0) {
      return 0d;
    }
    double dot = 0;
    double leftNorm = 0;
    double rightNorm = 0;
    for (int i = 0; i < left.length; i++) {
      dot += (double) left[i] * right[i];
      leftNorm += (double) left[i] * left[i];
      rightNorm += (double) right[i] * right[i];
    }
    if (leftNorm == 0 || rightNorm == 0) {
      return 0d;
    }
    double cosine = dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
    return (cosine + 1d) / 2d;
  }

  private static OptionalDouble optional(Double value) {
    return value == null ? OptionalDouble.empty() : OptionalDouble.of(value);
  }

  /**
   * Applies this run's overrides to the stored snapshot. The result is what gets persisted with the
   * run, so the stored answers and the overrides are never separated after the fact.
   */
  private static PatientProfileSnapshot apply(PatientProfileSnapshot stored, Overrides overrides) {
    return new PatientProfileSnapshot(
        stored.patientId(),
        stored.takenAt(),
        stored.ageRange(),
        Optional.ofNullable(overrides.concerns()).orElse(stored.concerns()),
        stored.goals(),
        Optional.ofNullable(overrides.preferredApproaches()).orElse(stored.preferredApproaches()),
        Optional.ofNullable(overrides.preferredFormats()).orElse(stored.preferredFormats()),
        Optional.ofNullable(overrides.preferredLanguages()).orElse(stored.preferredLanguages()),
        Optional.ofNullable(overrides.languageStrength()).orElse(stored.languageStrength()),
        overrides.preferredTherapistGender() != null
            ? overrides.preferredTherapistGender()
            : stored.preferredTherapistGender(),
        Optional.ofNullable(overrides.genderStrength()).orElse(stored.genderStrength()),
        stored.communicationStyle(),
        stored.goalNotes(),
        stored.specialCategoryOptIn(),
        stored.culturalPreferences(),
        stored.religiousConsiderations());
  }
}
