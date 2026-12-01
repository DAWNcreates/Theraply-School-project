package com.theraply.content.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.io.Serializable;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/**
 * How far one person got through one item (section 5.12).
 *
 * <p>Keyed by item and user, so recording progress is an upsert and a client that reports the same
 * position twice does not create two rows.
 */
@Entity
@Table(name = "content_progress")
public class ContentProgress {

  @Embeddable
  public record Id(@Column(name = "item_id") UUID itemId, @Column(name = "user_id") UUID userId)
      implements Serializable {

    public Id {
      Objects.requireNonNull(itemId, "itemId");
      Objects.requireNonNull(userId, "userId");
    }
  }

  @EmbeddedId private Id id;

  @Column(nullable = false)
  private int percent;

  @Column(name = "last_viewed_at", nullable = false)
  private Instant lastViewedAt;

  @Column(name = "completed_at")
  private Instant completedAt;

  protected ContentProgress() {}

  public ContentProgress(UUID itemId, UUID userId, int percent, Instant now) {
    this.id = new Id(itemId, userId);
    advance(percent, now);
  }

  /** Progress only moves forward: a client reopening at the top must not reset it to zero. */
  public void record(int percent, Instant now) {
    advance(percent, now);
  }

  private void advance(int percent, Instant now) {
    this.percent = Math.max(this.percent, Math.clamp(percent, 0, 100));
    this.lastViewedAt = now;
    if (this.percent >= 100 && completedAt == null) {
      this.completedAt = now;
    }
  }

  public Id getId() {
    return id;
  }

  public UUID getItemId() {
    return id.itemId();
  }

  public UUID getUserId() {
    return id.userId();
  }

  public int getPercent() {
    return percent;
  }

  public Instant getLastViewedAt() {
    return lastViewedAt;
  }

  public Instant getCompletedAt() {
    return completedAt;
  }
}
