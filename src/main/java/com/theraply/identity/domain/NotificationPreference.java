package com.theraply.identity.domain;

import com.theraply.identity.NotificationChannel;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;

/**
 * One switch for one notification type on one channel. Absence means the default applies; the
 * notifications module decides what the default is.
 */
@Entity
@Table(name = "notification_preference")
public class NotificationPreference {

  @Id private UUID id;

  @Column(name = "user_id", nullable = false)
  private UUID userId;

  /** Notification type code owned by the notifications module (Phase 5). */
  @Column(nullable = false)
  private String type;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private NotificationChannel channel;

  @Column(nullable = false)
  private boolean enabled;

  protected NotificationPreference() {}

  public NotificationPreference(
      UUID userId, String type, NotificationChannel channel, boolean enabled) {
    this.id = UUID.randomUUID();
    this.userId = userId;
    this.type = type;
    this.channel = channel;
    this.enabled = enabled;
  }

  public void setEnabled(boolean enabled) {
    this.enabled = enabled;
  }

  public UUID getUserId() {
    return userId;
  }

  public String getType() {
    return type;
  }

  public NotificationChannel getChannel() {
    return channel;
  }

  public boolean isEnabled() {
    return enabled;
  }
}
