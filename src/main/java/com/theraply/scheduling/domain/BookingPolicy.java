package com.theraply.scheduling.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

/**
 * How one therapist wants bookings handled (section 5.6).
 *
 * <p>Each limit is nullable and falls back to the platform default, so raising a default later
 * applies to every therapist who never expressed a preference, rather than only to new ones.
 */
@Entity
@Table(name = "therapist_booking_policy")
public class BookingPolicy {

  @Id
  @Column(name = "therapist_id")
  private UUID therapistId;

  @Column(name = "auto_confirm", nullable = false)
  private boolean autoConfirm = true;

  @Column(name = "min_notice_minutes")
  private Integer minNoticeMinutes;

  @Column(name = "cancellation_window_minutes")
  private Integer cancellationWindowMinutes;

  @Column(name = "max_reschedules")
  private Integer maxReschedules;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected BookingPolicy() {}

  public BookingPolicy(UUID therapistId, Instant now) {
    this.therapistId = therapistId;
    this.createdAt = now;
    this.updatedAt = now;
  }

  public void update(
      boolean autoConfirm,
      Integer minNoticeMinutes,
      Integer cancellationWindowMinutes,
      Integer maxReschedules,
      Instant now) {
    this.autoConfirm = autoConfirm;
    this.minNoticeMinutes = minNoticeMinutes;
    this.cancellationWindowMinutes = cancellationWindowMinutes;
    this.maxReschedules = maxReschedules;
    this.updatedAt = now;
  }

  public Duration minNotice(Duration platformDefault) {
    return minNoticeMinutes == null ? platformDefault : Duration.ofMinutes(minNoticeMinutes);
  }

  public Duration cancellationWindow(Duration platformDefault) {
    return cancellationWindowMinutes == null
        ? platformDefault
        : Duration.ofMinutes(cancellationWindowMinutes);
  }

  public int maxReschedules(int platformDefault) {
    return maxReschedules == null ? platformDefault : maxReschedules;
  }

  public UUID getTherapistId() {
    return therapistId;
  }

  public boolean isAutoConfirm() {
    return autoConfirm;
  }

  public Integer getMinNoticeMinutes() {
    return minNoticeMinutes;
  }

  public Integer getCancellationWindowMinutes() {
    return cancellationWindowMinutes;
  }

  public Integer getMaxReschedules() {
    return maxReschedules;
  }
}
