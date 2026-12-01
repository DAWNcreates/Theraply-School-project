package com.theraply.audit.infra;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.theraply.AbstractIntegrationTest;
import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.audit.Audited;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.transaction.support.TransactionTemplate;

@Import(AuditLogTest.TestBeans.class)
class AuditLogTest extends AbstractIntegrationTest {

  @TestConfiguration(proxyBeanMethods = false)
  static class TestBeans {
    @Bean
    Probe auditProbe() {
      return new Probe();
    }
  }

  public static class Probe {

    @Audited(
        action = "PATIENT_DATA_READ",
        resourceType = "CHECK_IN",
        resourceId = "#resourceId",
        subjectPatientId = "#patientId")
    public String read(UUID patientId, String resourceId) {
      return "content that must never be audited";
    }

    @Audited(
        action = "PATIENT_DATA_READ",
        resourceType = "CHECK_IN",
        subjectPatientId = "#patientId")
    public void denied(UUID patientId) {
      throw new AccessDeniedException("nope");
    }

    @Audited(
        action = "PATIENT_DATA_READ",
        resourceType = "CHECK_IN",
        subjectPatientId = "#patientId")
    public void broken(UUID patientId) {
      throw new IllegalStateException("boom");
    }
  }

  @Autowired Probe probe;
  @Autowired AuditService audit;
  @Autowired JdbcTemplate jdbc;
  @Autowired TransactionTemplate tx;

  private final UUID patientId = UUID.randomUUID();
  private final UUID therapistId = UUID.randomUUID();

  @AfterEach
  void clearSecurityContext() {
    SecurityContextHolder.clearContext();
  }

  private void authenticateAsTherapist() {
    Jwt jwt =
        Jwt.withTokenValue("t")
            .header("alg", "none")
            .subject(therapistId.toString())
            .claim("role", "THERAPIST")
            .build();
    SecurityContextHolder.getContext()
        .setAuthentication(
            new JwtAuthenticationToken(jwt, List.of(new SimpleGrantedAuthority("ROLE_THERAPIST"))));
  }

  private List<Map<String, Object>> eventsForPatient() {
    return jdbc.queryForList(
        "select * from audit_event where subject_patient_id = ? order by occurred_at", patientId);
  }

  @Test
  void auditedMethodRecordsActorSubjectAndResource() {
    authenticateAsTherapist();

    probe.read(patientId, "checkin-42");

    Map<String, Object> event = eventsForPatient().getFirst();
    assertThat(event)
        .containsEntry("actor_id", therapistId)
        .containsEntry("actor_role", "THERAPIST")
        .containsEntry("action", "PATIENT_DATA_READ")
        .containsEntry("resource_type", "CHECK_IN")
        .containsEntry("resource_id", "checkin-42")
        .containsEntry("outcome", "SUCCESS");
    assertThat(event.toString()).doesNotContain("content that must never be audited");
  }

  @Test
  void deniedAndFailedCallsAreAuditedAndTheExceptionIsRethrown() {
    authenticateAsTherapist();

    assertThatThrownBy(() -> probe.denied(patientId)).isInstanceOf(AccessDeniedException.class);
    assertThatThrownBy(() -> probe.broken(patientId)).isInstanceOf(IllegalStateException.class);

    assertThat(eventsForPatient())
        .extracting(e -> e.get("outcome"))
        .containsExactly("DENIED", "FAILURE");
  }

  @Test
  void outsideARequestTheActorIsTheSystem() {
    audit.record(
        new AuditEntry(
            "RETENTION_JOB_RUN", "SYSTEM_JOB", "job-1", patientId, AuditOutcome.SUCCESS));

    Map<String, Object> event = eventsForPatient().getFirst();
    assertThat(event).containsEntry("actor_role", "SYSTEM").containsEntry("actor_id", null);
  }

  @Test
  void auditRecordSurvivesARolledBackBusinessTransaction() {
    authenticateAsTherapist();

    assertThatThrownBy(
            () ->
                tx.executeWithoutResult(
                    status -> {
                      probe.read(patientId, "checkin-7");
                      throw new IllegalStateException("business failure after the read");
                    }))
        .isInstanceOf(IllegalStateException.class);

    assertThat(eventsForPatient()).hasSize(1);
  }

  @Test
  void databaseRefusesToUpdateDeleteOrTruncateAuditEvents() {
    audit.record(
        new AuditEntry("CONSENT_WITHDRAWN", "CONSENT", "ai", patientId, AuditOutcome.SUCCESS));

    // Spring wraps the PSQLException; the trigger's message is on the root cause.
    assertThatThrownBy(
            () ->
                jdbc.update(
                    "update audit_event set outcome = 'FAILURE' where subject_patient_id = ?",
                    patientId))
        .isInstanceOf(DataAccessException.class)
        .rootCause()
        .hasMessageContaining("append-only");
    assertThatThrownBy(
            () -> jdbc.update("delete from audit_event where subject_patient_id = ?", patientId))
        .isInstanceOf(DataAccessException.class)
        .rootCause()
        .hasMessageContaining("append-only");
    assertThatThrownBy(() -> jdbc.execute("truncate table audit_event"))
        .isInstanceOf(DataAccessException.class)
        .rootCause()
        .hasMessageContaining("append-only");

    assertThat(eventsForPatient()).hasSize(1);
  }
}
