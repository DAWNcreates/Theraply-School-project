package com.theraply.scheduling.domain;

import com.theraply.shared.privacy.Sensitive;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/**
 * The secret behind a calendar subscription URL.
 *
 * <p>A subscription feed is fetched by a calendar client that cannot log in, so the URL itself is
 * the credential. It is therefore stored hashed, exactly like a password: a leaked database must
 * not hand out working feed URLs. It is also revocable, because a URL pasted into a calendar app
 * can end up anywhere.
 */
@Entity
@Table(name = "calendar_feed_token")
@Sensitive // the token is a bearer credential
public class CalendarFeedToken {

  @Id private UUID id;

  @Column(name = "user_id", nullable = false, updatable = false)
  private UUID userId;

  @Column(name = "token_hash", nullable = false, updatable = false)
  private String tokenHash;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "revoked_at")
  private Instant revokedAt;

  protected CalendarFeedToken() {}

  public CalendarFeedToken(UUID userId, String tokenHash, Instant now) {
    this.id = UUID.randomUUID();
    this.userId = userId;
    this.tokenHash = tokenHash;
    this.createdAt = now;
  }

  public void revoke(Instant now) {
    this.revokedAt = now;
  }

  public boolean isActive() {
    return revokedAt == null;
  }

  /** Never prints the hash (N7). */
  @Override
  public String toString() {
    return "CalendarFeedToken[id=" + id + ", userId=" + userId + ", active=" + isActive() + "]";
  }

  public UUID getId() {
    return id;
  }

  public UUID getUserId() {
    return userId;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public Instant getRevokedAt() {
    return revokedAt;
  }
}
