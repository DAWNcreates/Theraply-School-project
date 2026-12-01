package com.theraply.audit.infra;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditService;
import com.theraply.shared.logging.CorrelationIdFilter;
import com.theraply.shared.security.AuthenticatedUser;
import com.theraply.shared.security.CurrentUser;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.sql.Timestamp;
import java.time.Clock;
import java.util.HexFormat;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

@Service
class JdbcAuditService implements AuditService {

  private static final String SYSTEM_ROLE = "SYSTEM";

  private final JdbcClient jdbc;
  private final Clock clock;
  private final AuditProperties properties;

  JdbcAuditService(JdbcClient jdbc, Clock clock, AuditProperties properties) {
    this.jdbc = jdbc;
    this.clock = clock;
    this.properties = properties;
  }

  @Override
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void record(AuditEntry entry) {
    AuthenticatedUser actor = CurrentUser.get().orElse(null);
    jdbc.sql(
            """
            insert into audit_event
              (id, occurred_at, actor_id, actor_role, action, resource_type, resource_id,
               subject_patient_id, outcome, ip_hash, correlation_id)
            values
              (:id, :occurredAt, :actorId, :actorRole, :action, :resourceType, :resourceId,
               :subjectPatientId, :outcome, :ipHash, :correlationId)
            """)
        .param("id", UUID.randomUUID())
        .param("occurredAt", Timestamp.from(clock.instant()))
        .param("actorId", actor == null ? null : actor.id())
        .param("actorRole", actor == null ? SYSTEM_ROLE : actor.role().name())
        .param("action", entry.action())
        .param("resourceType", entry.resourceType())
        .param("resourceId", entry.resourceId())
        .param("subjectPatientId", entry.subjectPatientId())
        .param("outcome", entry.outcome().name())
        .param("ipHash", hashedClientIp())
        .param("correlationId", CorrelationIdFilter.current())
        .update();
  }

  private String hashedClientIp() {
    if (!(RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs)) {
      return null;
    }
    HttpServletRequest request = attrs.getRequest();
    String ip = request.getRemoteAddr();
    if (ip == null) {
      return null;
    }
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(
          new SecretKeySpec(
              properties.ipHashSalt().getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
      return HexFormat.of().formatHex(mac.doFinal(ip.getBytes(StandardCharsets.UTF_8)));
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException(e);
    }
  }
}
