package com.theraply.notifications.domain;

import com.theraply.notifications.NotificationStatus;
import com.theraply.notifications.NotificationType;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToMany;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * One thing a user is told (section 5.13).
 *
 * <p>The payload is identifiers and a deep link, never content. A notification travels to email,
 * SMS and push — onto a lock screen, through a mail provider, past whoever is looking at the phone
 * — so "your therapist replied" is acceptable and the reply itself never is (N7). A test asserts
 * this for every payload the application produces.
 */
@Entity
@Table(name = "notification")
public class Notification {

  @Id private UUID id;

  @Column(name = "recipient_id", nullable = false, updatable = false)
  private UUID recipientId;

  @Column(nullable = false, updatable = false)
  private String type;

  /** JSON, written by {@code NotificationService}; see the class note on what may go in it. */
  @Column(nullable = false, updatable = false, columnDefinition = "jsonb")
  @org.hibernate.annotations.JdbcTypeCode(org.hibernate.type.SqlTypes.JSON)
  private String payload;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private NotificationStatus status = NotificationStatus.PENDING;

  @Column(name = "scheduled_for", nullable = false)
  private Instant scheduledFor;

  @Column(name = "sent_at")
  private Instant sentAt;

  @Column(name = "read_at")
  private Instant readAt;

  /**
   * Set for anything that could be generated more than once — reminders above all. The unique index
   * on this column is what makes reminder scheduling idempotent rather than a job that double-sends
   * whenever it overlaps itself.
   */
  @Column(name = "dedupe_key", updatable = false)
  private String dedupeKey;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @OneToMany(cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.EAGER)
  @JoinColumn(name = "notification_id", nullable = false)
  private List<NotificationDelivery> deliveries = new ArrayList<>();

  @Version private long version;

  protected Notification() {}

  public Notification(
      UUID recipientId,
      NotificationType type,
      String payloadJson,
      Instant scheduledFor,
      String dedupeKey,
      Instant now) {
    this.id = UUID.randomUUID();
    this.recipientId = recipientId;
    this.type = type.code();
    this.payload = payloadJson;
    this.scheduledFor = scheduledFor;
    this.dedupeKey = dedupeKey;
    this.createdAt = now;
  }

  public void recordDelivery(NotificationDelivery delivery) {
    deliveries.add(delivery);
  }

  /** Settles the notification from what its channels actually did. */
  public void settle(Instant now) {
    if (deliveries.isEmpty()) {
      this.status = NotificationStatus.SUPPRESSED;
      return;
    }
    boolean anySent = deliveries.stream().anyMatch(NotificationDelivery::isSent);
    boolean allSuppressed = deliveries.stream().allMatch(NotificationDelivery::isSuppressed);

    if (anySent) {
      this.status = NotificationStatus.SENT;
      this.sentAt = now;
    } else if (allSuppressed) {
      this.status = NotificationStatus.SUPPRESSED;
    } else {
      this.status = NotificationStatus.FAILED;
    }
  }

  public void markRead(Instant now) {
    if (readAt == null) {
      this.readAt = now;
    }
  }

  public boolean isDue(Instant now) {
    return status == NotificationStatus.PENDING && !scheduledFor.isAfter(now);
  }

  public UUID getId() {
    return id;
  }

  public UUID getRecipientId() {
    return recipientId;
  }

  public String getType() {
    return type;
  }

  public String getPayload() {
    return payload;
  }

  public NotificationStatus getStatus() {
    return status;
  }

  public Instant getScheduledFor() {
    return scheduledFor;
  }

  public Instant getSentAt() {
    return sentAt;
  }

  public Instant getReadAt() {
    return readAt;
  }

  public String getDedupeKey() {
    return dedupeKey;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public List<NotificationDelivery> getDeliveries() {
    return List.copyOf(deliveries);
  }
}
