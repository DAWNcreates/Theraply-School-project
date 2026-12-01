package com.theraply.identity.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.shared.error.BusinessRuleException;
import com.theraply.shared.error.NotFoundException;
import com.theraply.shared.privacy.PersonalDataContributor;
import com.theraply.shared.privacy.Sensitive;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

/**
 * Data-subject rights: export and erasure (N12).
 *
 * <p>The work is done by each module's {@link PersonalDataContributor}; this class is the
 * orchestration and the accounting. Three things it deliberately does:
 *
 * <ul>
 *   <li><b>asks every contributor</b>, rather than holding a list of areas. A new module that holds
 *       personal data joins an export by implementing the interface; nothing here has to be
 *       remembered and updated, which is how areas get missed;
 *   <li><b>audits both</b>, with the export's section names and the erasure's counts (N6);
 *   <li><b>records the request but never the payload</b>. A file containing everything about a
 *       person, kept in a table, is the thing this feature exists to give them control over.
 * </ul>
 *
 * <p>What erasure does <em>not</em> remove is as deliberate as what it does: the audit log is
 * append-only, invoices are kept, and clinical records belonging to a therapist are untouched. Each
 * of those is a legal question the product has not answered yet — docs/OPEN_QUESTIONS.md #6, #7 —
 * and the export tells the patient plainly which areas were left, rather than implying everything
 * is gone. {@code TODO(legal-review)}
 */
@Service
public class PrivacyService {

  private static final Logger log = LoggerFactory.getLogger(PrivacyService.class);

  /** Everything the platform holds about one person, section by section. */
  @Sensitive
  public record Export(
      UUID userId,
      Instant generatedAt,
      Map<String, List<Map<String, Object>>> sections,
      List<String> notIncluded) {

    /** N7: an export is the most sensitive object the system can produce. */
    @Override
    public String toString() {
      return "Export[userId=" + userId + ", sections=" + sections.size() + "]";
    }
  }

  /** What an erasure removed, by area. Counts only. */
  public record ErasureReport(
      UUID userId, Instant completedAt, Map<String, Integer> removed, List<String> retained) {}

  /**
   * Areas an export or erasure deliberately leaves alone, told to the patient in their own words
   * rather than left for them to discover.
   */
  private static final List<String> NOT_IN_EXPORT =
      List.of(
          "Private notes your therapist wrote for themselves. They are never shared, exported or "
              + "searched, and they are not yours to receive; ask your therapist about their "
              + "records.",
          "The internal vectors used to search your own entries. They are an unreadable encoding "
              + "of writing this export already contains in full.");

  private static final List<String> RETAINED_AFTER_ERASURE =
      List.of(
          "The access log, which records who looked at your data. It cannot be altered by anyone, "
              + "including you, because that is what makes it an access log.",
          "Invoices and payment records, where they must be kept for accounting.",
          "Your therapist's own clinical records and their side of your conversations.",
          "Appointments and sessions, which are also your therapist's record. They no longer name "
              + "you: your account has been anonymised.");

  private final List<PersonalDataContributor> contributors;
  private final com.theraply.identity.infra.UserRepository users;
  private final AuditService audit;
  private final JdbcClient jdbc;
  private final ObjectMapper mapper;
  private final Clock clock;

  PrivacyService(
      List<PersonalDataContributor> contributors,
      com.theraply.identity.infra.UserRepository users,
      AuditService audit,
      JdbcClient jdbc,
      ObjectMapper mapper,
      Clock clock) {
    this.contributors = contributors;
    this.users = users;
    this.audit = audit;
    this.jdbc = jdbc;
    this.mapper = mapper;
    this.clock = clock;
  }

  /** Builds the export. Nothing is stored but the fact that it was asked for. */
  @Transactional
  public Export export(UUID userId) {
    users.findById(userId).orElseThrow(NotFoundException::new);
    Instant now = clock.instant();
    UUID requestId = record(userId, "EXPORT", now);

    Map<String, List<Map<String, Object>>> sections = new TreeMap<>();
    for (PersonalDataContributor contributor : contributors) {
      List<Map<String, Object>> rows = contributor.export(userId);
      if (!rows.isEmpty()) {
        sections.merge(
            contributor.sectionName(),
            rows,
            (existing, added) -> {
              List<Map<String, Object>> merged = new ArrayList<>(existing);
              merged.addAll(added);
              return merged;
            });
      }
    }

    complete(requestId, now, Map.of("sections", sections.size()));
    audit.record(
        new AuditEntry("DATA_EXPORTED", "USER", userId.toString(), userId, AuditOutcome.SUCCESS));
    log.info("Data export produced for {} across {} sections", userId, sections.size());
    return new Export(userId, now, sections, NOT_IN_EXPORT);
  }

  /**
   * Erases the account.
   *
   * <p>Irreversible, and it ends the session: every contributor removes or anonymises what it
   * holds, and the account itself is anonymised rather than deleted so that records belonging to
   * other people stay intact.
   */
  @Transactional
  public ErasureReport erase(UUID userId) {
    var user = users.findById(userId).orElseThrow(NotFoundException::new);
    if (user.getStatus() == com.theraply.identity.UserStatus.DELETED) {
      throw new BusinessRuleException("account-already-erased", Map.of());
    }
    Instant now = clock.instant();
    UUID requestId = record(userId, "ERASURE", now);

    Map<String, Integer> removed = new LinkedHashMap<>();
    for (PersonalDataContributor contributor : contributors) {
      contributor
          .erase(userId)
          .forEach(
              (area, count) ->
                  removed.merge(contributor.sectionName() + "." + area, count, Integer::sum));
    }

    complete(requestId, now, removed);
    audit.record(
        new AuditEntry("ACCOUNT_ERASED", "USER", userId.toString(), userId, AuditOutcome.SUCCESS));
    log.info("Account {} erased; {} areas affected", userId, removed.size());
    return new ErasureReport(userId, now, removed, RETAINED_AFTER_ERASURE);
  }

  /** What the person has asked for before, so they can see their own requests. */
  @Transactional(readOnly = true)
  public List<Map<String, Object>> history(UUID userId) {
    return jdbc.sql(
            """
            select kind, status, requested_at, completed_at
              from privacy_request
             where user_id = ?
             order by requested_at desc
            """)
        .param(userId)
        .query(
            (rs, rowNum) -> {
              Map<String, Object> row = new LinkedHashMap<>();
              row.put("kind", rs.getString("kind"));
              row.put("status", rs.getString("status"));
              row.put("requestedAt", rs.getTimestamp("requested_at").toInstant());
              Timestamp completed = rs.getTimestamp("completed_at");
              row.put("completedAt", completed == null ? null : completed.toInstant());
              return row;
            })
        .list();
  }

  private UUID record(UUID userId, String kind, Instant now) {
    UUID id = UUID.randomUUID();
    jdbc.sql(
            """
            insert into privacy_request (id, user_id, kind, status, requested_at)
            values (?, ?, ?, 'REQUESTED', ?)
            """)
        .param(id)
        .param(userId)
        .param(kind)
        .param(Timestamp.from(now))
        .update();
    return id;
  }

  private void complete(UUID requestId, Instant now, Map<String, ?> summary) {
    jdbc.sql(
            """
            update privacy_request
               set status = 'COMPLETED', completed_at = ?, summary = cast(? as jsonb)
             where id = ?
            """)
        .param(Timestamp.from(now))
        .param(mapper.writeValueAsString(summary))
        .param(requestId)
        .update();
  }
}
