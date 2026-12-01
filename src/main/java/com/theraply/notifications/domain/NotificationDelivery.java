package com.theraply.notifications.domain;

import com.theraply.identity.NotificationChannel;
import com.theraply.notifications.NotificationStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/**
 * What happened on one channel for one notification.
 *
 * <p>Failures are recorded as a short code, never the provider's message: a bounce or gateway
 * response can quote the address, the subject or the body back at us, and that would put content
 * into a table people read while debugging (N7).
 */
@Entity
@Table(name = "notification_delivery")
public class NotificationDelivery {

  @Id private UUID id;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, updatable = false)
  private NotificationChannel channel;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private NotificationStatus status;

  @Column(name = "failure_code")
  private String failureCode;

  @Column(name = "attempted_at")
  private Instant attemptedAt;

  protected NotificationDelivery() {}

  private NotificationDelivery(
      NotificationChannel channel, NotificationStatus status, String failureCode, Instant at) {
    this.id = UUID.randomUUID();
    this.channel = channel;
    this.status = status;
    this.failureCode = failureCode;
    this.attemptedAt = at;
  }

  public static NotificationDelivery sent(NotificationChannel channel, Instant at) {
    return new NotificationDelivery(channel, NotificationStatus.SENT, null, at);
  }

  public static NotificationDelivery failed(
      NotificationChannel channel, String failureCode, Instant at) {
    return new NotificationDelivery(channel, NotificationStatus.FAILED, failureCode, at);
  }

  /** The user's preferences ruled this channel out; nothing was attempted. */
  public static NotificationDelivery suppressed(NotificationChannel channel, Instant at) {
    return new NotificationDelivery(channel, NotificationStatus.SUPPRESSED, null, at);
  }

  public boolean isSent() {
    return status == NotificationStatus.SENT;
  }

  public boolean isSuppressed() {
    return status == NotificationStatus.SUPPRESSED;
  }

  public UUID getId() {
    return id;
  }

  public NotificationChannel getChannel() {
    return channel;
  }

  public NotificationStatus getStatus() {
    return status;
  }

  public String getFailureCode() {
    return failureCode;
  }

  public Instant getAttemptedAt() {
    return attemptedAt;
  }
}
