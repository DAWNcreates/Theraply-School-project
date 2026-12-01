package com.theraply.audit.infra;

import com.theraply.shared.privacy.PersonalDataContributor;
import java.sql.Timestamp;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Who looked at this person's data (N12, N6).
 *
 * <p>This is the part of an export that a patient is least likely to expect and most entitled to: a
 * list of every time a therapist or administrator read something of theirs. Actors appear by role
 * and id, not by name — resolving names would mean this module reading the identity module's
 * tables, and the id is enough to ask.
 *
 * <p>Nothing here is ever erased. The audit log is append-only by database trigger (N6), and an
 * access record that can be deleted by the person whose data was accessed is not an audit log.
 */
@Component
class AuditPersonalData implements PersonalDataContributor {

  private final JdbcClient jdbc;

  AuditPersonalData(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  @Override
  public String sectionName() {
    return "accessLog";
  }

  @Override
  @Transactional(readOnly = true)
  public List<Map<String, Object>> export(UUID userId) {
    return jdbc.sql(
            """
            select occurred_at, actor_role, action, resource_type, outcome
              from audit_event
             where subject_patient_id = ?
             order by occurred_at desc
             limit 5000
            """)
        .param(userId)
        .query(
            (rs, rowNum) -> {
              Map<String, Object> row = new LinkedHashMap<>();
              row.put("type", "accessEvent");
              Timestamp occurredAt = rs.getTimestamp("occurred_at");
              row.put("occurredAt", occurredAt == null ? null : occurredAt.toInstant());
              row.put("actorRole", rs.getString("actor_role"));
              row.put("action", rs.getString("action"));
              row.put("resourceType", rs.getString("resource_type"));
              row.put("outcome", rs.getString("outcome"));
              return row;
            })
        .list();
  }
}
