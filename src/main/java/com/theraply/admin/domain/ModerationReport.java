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

/** Someone reporting a user, a message, a review or a content item (section 5.16). */
@Entity
@Table(name = "moderation_report")
@Sensitive // the reporter's own words, which can quote the abuse being reported
public class ModerationReport {

  public enum TargetType {
    USER,
    MESSAGE,
    REVIEW,
    CONTENT
  }

  public enum Status {
    OPEN,
    IN_CASE,
    CLOSED
  }

  @Id private UUID id;

  @Column(name = "reporter_id", nullable = false, updatable = false)
  private UUID reporterId;

  @Enumerated(EnumType.STRING)
  @Column(name = "target_type", nullable = false, updatable = false)
  private TargetType targetType;

  @Column(name = "target_id", nullable = false, updatable = false)
  private UUID targetId;

  @Column(name = "reason_code", nullable = false, updatable = false)
  private String reasonCode;

  @Convert(converter = EncryptedStringConverter.class)
  @Column(updatable = false)
  private String details;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private Status status = Status.OPEN;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Version private long version;

  protected ModerationReport() {}

  public ModerationReport(
      UUID reporterId,
      TargetType targetType,
      UUID targetId,
      String reasonCode,
      String details,
      Instant now) {
    this.id = UUID.randomUUID();
    this.reporterId = reporterId;
    this.targetType = targetType;
    this.targetId = targetId;
    this.reasonCode = reasonCode;
    this.details = details;
    this.createdAt = now;
  }

  public void moveIntoCase() {
    this.status = Status.IN_CASE;
  }

  public void close() {
    this.status = Status.CLOSED;
  }

  /** Identifiers only (N7). */
  @Override
  public String toString() {
    return "ModerationReport[id=" + id + ", targetType=" + targetType + "]";
  }

  public UUID getId() {
    return id;
  }

  public UUID getReporterId() {
    return reporterId;
  }

  public TargetType getTargetType() {
    return targetType;
  }

  public UUID getTargetId() {
    return targetId;
  }

  public String getReasonCode() {
    return reasonCode;
  }

  public String getDetails() {
    return details;
  }

  public Status getStatus() {
    return status;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
