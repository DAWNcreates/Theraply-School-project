package com.theraply.matching.infra;

import com.theraply.matching.MatchFactor;
import com.theraply.matching.domain.MatchRecord;
import com.theraply.matching.domain.MatchingEngine.FactorScore;
import com.theraply.matching.domain.MatchingEngine.Match;
import com.theraply.matching.domain.MatchingEngine.Reason;
import com.theraply.patients.PatientProfileSnapshot;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/**
 * Persists matching runs so a recommendation can be reproduced and explained later (section 6.1
 * step 5).
 *
 * <p>Uses {@code JdbcClient} rather than JPA because a run is an immutable record with two JSON
 * columns, not an aggregate anything edits — the same reasoning as {@code SnapshotStore}. The
 * snapshot and the weights are copied into the row on purpose: a later change to either must not
 * silently rewrite the history of what a patient was told.
 */
@Component
public class MatchRunStore {

  private static final TypeReference<Map<MatchFactor, FactorScore>> FACTORS =
      new TypeReference<>() {};
  private static final TypeReference<List<Reason>> REASONS = new TypeReference<>() {};
  private static final TypeReference<Map<MatchFactor, Double>> WEIGHTS = new TypeReference<>() {};

  private final JdbcClient jdbc;
  private final ObjectMapper mapper;

  MatchRunStore(JdbcClient jdbc, ObjectMapper mapper) {
    this.jdbc = jdbc;
    this.mapper = mapper;
  }

  public UUID save(
      UUID patientId,
      PatientProfileSnapshot snapshot,
      Map<MatchFactor, Double> weights,
      String algorithmVersion,
      List<Match> matches,
      Instant now) {

    UUID runId = UUID.randomUUID();
    jdbc.sql(
            """
            insert into match_run (id, patient_id, algorithm_version, snapshot, weights, created_at)
            values (:id, :patientId, :version, cast(:snapshot as jsonb), cast(:weights as jsonb),
                    :createdAt)
            """)
        .param("id", runId)
        .param("patientId", patientId)
        .param("version", algorithmVersion)
        .param("snapshot", mapper.writeValueAsString(snapshot))
        .param("weights", mapper.writeValueAsString(weights))
        .param("createdAt", Timestamp.from(now))
        .update();

    for (Match match : matches) {
      jdbc.sql(
              """
              insert into match_result
                     (id, run_id, therapist_id, rank_position, score, factors, reasons)
              values (:id, :runId, :therapistId, :rank, :score, cast(:factors as jsonb),
                      cast(:reasons as jsonb))
              """)
          .param("id", UUID.randomUUID())
          .param("runId", runId)
          .param("therapistId", match.therapistId())
          .param("rank", match.rank())
          .param("score", BigDecimal.valueOf(match.score()))
          .param("factors", mapper.writeValueAsString(match.factors()))
          .param("reasons", mapper.writeValueAsString(match.reasons()))
          .update();
    }
    return runId;
  }

  /** A run with its results, or empty when it does not exist or belongs to someone else. */
  public Optional<MatchRecord.Run> findForPatient(UUID runId, UUID patientId) {
    Optional<MatchRecord.Run> run =
        jdbc.sql(
                """
                select id, patient_id, algorithm_version, snapshot, weights, created_at
                  from match_run
                 where id = :id and patient_id = :patientId
                """)
            .param("id", runId)
            .param("patientId", patientId)
            .query(
                (rs, rowNum) ->
                    new MatchRecord.Run(
                        rs.getObject("id", UUID.class),
                        rs.getObject("patient_id", UUID.class),
                        rs.getString("algorithm_version"),
                        mapper.readValue(rs.getString("snapshot"), PatientProfileSnapshot.class),
                        new EnumMap<>(mapper.readValue(rs.getString("weights"), WEIGHTS)),
                        rs.getTimestamp("created_at").toInstant(),
                        List.of()))
            .optional();

    return run.map(found -> found.withResults(resultsOf(runId)));
  }

  /** The most recent run for a patient, used to attach a change request to what they were shown. */
  public Optional<UUID> latestRunId(UUID patientId) {
    return jdbc.sql(
            """
            select id from match_run
             where patient_id = :patientId
             order by created_at desc
             limit 1
            """)
        .param("patientId", patientId)
        .query((rs, rowNum) -> rs.getObject("id", UUID.class))
        .optional();
  }

  private List<MatchRecord.Result> resultsOf(UUID runId) {
    return jdbc.sql(
            """
            select therapist_id, rank_position, score, factors, reasons
              from match_result
             where run_id = :runId
             order by rank_position asc
            """)
        .param("runId", runId)
        .query(
            (rs, rowNum) ->
                new MatchRecord.Result(
                    rs.getObject("therapist_id", UUID.class),
                    rs.getInt("rank_position"),
                    rs.getBigDecimal("score").doubleValue(),
                    new EnumMap<>(mapper.readValue(rs.getString("factors"), FACTORS)),
                    mapper.readValue(rs.getString("reasons"), REASONS)))
        .list();
  }
}
