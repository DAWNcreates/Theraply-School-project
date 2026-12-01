package com.theraply.sessions.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/**
 * Who joined, who left, and how the connection held up (section 5.8).
 *
 * <p>Operational telemetry only. It exists so a session that went wrong can be explained — "the
 * patient's connection was poor throughout" — without anything being recorded about what was said.
 */
@Entity
@Table(name = "session_event")
public class SessionEvent {

  public enum Kind {
    JOINED,
    LEFT,
    CONNECTION_QUALITY,
    ENDED_BY_THERAPIST
  }

  public enum Quality {
    GOOD,
    FAIR,
    POOR
  }

  @Id private UUID id;

  @Column(name = "session_id", nullable = false, updatable = false)
  private UUID sessionId;

  @Column(name = "user_id", nullable = false, updatable = false)
  private UUID userId;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, updatable = false)
  private Kind kind;

  @Enumerated(EnumType.STRING)
  @Column(updatable = false)
  private Quality quality;

  @Column(name = "occurred_at", nullable = false, updatable = false)
  private Instant occurredAt;

  protected SessionEvent() {}

  public SessionEvent(UUID sessionId, UUID userId, Kind kind, Quality quality, Instant occurredAt) {
    this.id = UUID.randomUUID();
    this.sessionId = sessionId;
    this.userId = userId;
    this.kind = kind;
    this.quality = quality;
    this.occurredAt = occurredAt;
  }

  public UUID getId() {
    return id;
  }

  public UUID getSessionId() {
    return sessionId;
  }

  public UUID getUserId() {
    return userId;
  }

  public Kind getKind() {
    return kind;
  }

  public Quality getQuality() {
    return quality;
  }

  public Instant getOccurredAt() {
    return occurredAt;
  }
}
