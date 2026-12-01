package com.theraply.matching.domain;

import com.theraply.matching.MatchFactor;
import com.theraply.matching.domain.MatchingEngine.FactorScore;
import com.theraply.matching.domain.MatchingEngine.Reason;
import com.theraply.patients.PatientProfileSnapshot;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * A matching run as it was stored, which is what {@code GET /matching/runs/{id}} reads back.
 *
 * <p>Separate from {@link MatchingEngine}'s own types because a stored run also carries what it was
 * computed from — the snapshot and the weights in force at the time — so an old recommendation can
 * still be explained after the patient's profile or the configuration has moved on.
 */
public final class MatchRecord {

  private MatchRecord() {}

  public record Run(
      UUID runId,
      UUID patientId,
      String algorithmVersion,
      PatientProfileSnapshot snapshot,
      Map<MatchFactor, Double> weights,
      Instant createdAt,
      List<Result> results) {

    public Run withResults(List<Result> results) {
      return new Run(
          runId, patientId, algorithmVersion, snapshot, weights, createdAt, List.copyOf(results));
    }
  }

  public record Result(
      UUID therapistId,
      int rank,
      double score,
      Map<MatchFactor, FactorScore> factors,
      List<Reason> reasons) {}
}
