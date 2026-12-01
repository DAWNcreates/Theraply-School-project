package com.theraply.patients.infra;

import com.theraply.patients.PatientProfileSnapshot;
import java.sql.Timestamp;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

/**
 * Keeps an immutable copy of each structured profile so a matching run stays reproducible after the
 * patient edits their answers (section 6.1). Stored as JSON because the shape belongs to the
 * snapshot record, not to a schema other modules query.
 */
@Component
public class SnapshotStore {

  private final JdbcClient jdbc;
  private final ObjectMapper mapper;

  SnapshotStore(JdbcClient jdbc, ObjectMapper mapper) {
    this.jdbc = jdbc;
    this.mapper = mapper;
  }

  public UUID save(PatientProfileSnapshot snapshot) {
    UUID id = UUID.randomUUID();
    jdbc.sql(
            """
            insert into patient_profile_snapshot (id, patient_id, taken_at, content)
            values (:id, :patientId, :takenAt, cast(:content as jsonb))
            """)
        .param("id", id)
        .param("patientId", snapshot.patientId())
        .param("takenAt", Timestamp.from(snapshot.takenAt()))
        .param("content", mapper.writeValueAsString(snapshot))
        .update();
    return id;
  }

  public Optional<PatientProfileSnapshot> findLatest(UUID patientId) {
    return jdbc.sql(
            """
            select content from patient_profile_snapshot
             where patient_id = :patientId
             order by taken_at desc
             limit 1
            """)
        .param("patientId", patientId)
        .query((rs, rowNum) -> read(rs.getString("content")))
        .optional();
  }

  public Optional<PatientProfileSnapshot> findById(UUID snapshotId) {
    return jdbc.sql("select content from patient_profile_snapshot where id = :id")
        .param("id", snapshotId)
        .query((rs, rowNum) -> read(rs.getString("content")))
        .optional();
  }

  private PatientProfileSnapshot read(String json) {
    return mapper.readValue(json, PatientProfileSnapshot.class);
  }
}
