package com.theraply.admin.domain;

import com.theraply.shared.crypto.EncryptedStringConverter;
import com.theraply.shared.privacy.Sensitive;
import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.UUID;

/**
 * A moderator working a report (section 5.16).
 *
 * <p>The snapshot is the reported content as it stood when it was reported, encrypted. It is the
 * only place in the system an administrator can see what one person wrote to another, and reading
 * it requires stating a reason that goes on the case timeline and in the audit log. The snapshot is
 * frozen on purpose: a message edited or deleted after being reported must not be able to change
 * what the moderator sees.
 */
@Entity
@Table(name = "moderation_case")
@Sensitive // holds a snapshot of reported content
public class ModerationCase {

  public enum Status {
    OPEN,
    RESOLVED
  }

  public enum Action {
    /** Nothing wrong found. */
    DISMISS,
    /** The person is told their behaviour was reported and reviewed. */
    WARN,
    /** A review or content item is taken down. */
    HIDE,
    /** The account is suspended. */
    SUSPEND
  }

  @Id private UUID id;

  @Column(name = "report_id", nullable = false, updatable = false)
  private UUID reportId;

  @Column(name = "assignee_id")
  private UUID assigneeId;

  @Column(name = "subject_user_id", updatable = false)
  private UUID subjectUserId;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private Status status = Status.OPEN;

  @Enumerated(EnumType.STRING)
  @Column
  private Action action;

  @Convert(converter = EncryptedStringConverter.class)
  @Column(updatable = false)
  private String snapshot;

  @Column(name = "incident_id")
  private UUID incidentId;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "resolved_at")
  private Instant resolvedAt;

  @Version private long version;

  protected ModerationCase() {}

  public ModerationCase(UUID reportId, UUID subjectUserId, String snapshot, Instant now) {
    this.id = UUID.randomUUID();
    this.reportId = reportId;
    this.subjectUserId = subjectUserId;
    this.snapshot = snapshot;
    this.createdAt = now;
  }

  public void assign(UUID assigneeId) {
    requireOpen();
    this.assigneeId = assigneeId;
  }

  public void linkIncident(UUID incidentId) {
    this.incidentId = incidentId;
  }

  public void resolve(Action action, Instant now) {
    requireOpen();
    this.action = action;
    this.status = Status.RESOLVED;
    this.resolvedAt = now;
  }

  private void requireOpen() {
    if (status != Status.OPEN) {
      throw new IllegalStateException("The case is already resolved");
    }
  }

  public boolean hasSnapshot() {
    return snapshot != null;
  }

  /** Identifiers only: the snapshot is exactly what must not reach a log (N7). */
  @Override
  public String toString() {
    return "ModerationCase[id=" + id + ", status=" + status + "]";
  }

  public UUID getId() {
    return id;
  }

  public UUID getReportId() {
    return reportId;
  }

  public UUID getAssigneeId() {
    return assigneeId;
  }

  public UUID getSubjectUserId() {
    return subjectUserId;
  }

  public Status getStatus() {
    return status;
  }

  public Action getAction() {
    return action;
  }

  /** Read only through {@code ModerationService#viewContent}, which demands and audits a reason. */
  public String getSnapshot() {
    return snapshot;
  }

  public UUID getIncidentId() {
    return incidentId;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public Instant getResolvedAt() {
    return resolvedAt;
  }
}
