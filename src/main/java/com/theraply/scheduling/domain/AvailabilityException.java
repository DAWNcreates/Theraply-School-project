package com.theraply.scheduling.domain;

import com.theraply.shared.privacy.Sensitive;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/**
 * A one-off deviation from the weekly pattern: time blocked out, or extra time offered.
 *
 * <p>The note is the therapist's own ("hospital appointment"), so it is never shown to patients and
 * never printed: to a patient a slot is simply not there.
 */
@Entity
@Table(name = "availability_exception")
@Sensitive // the note may say why a therapist is away
public class AvailabilityException {

  public enum Kind {
    /** Unavailable, even if a rule would otherwise offer it. */
    BLOCK,
    /** Available, outside the weekly pattern. */
    EXTRA
  }

  @Id private UUID id;

  @Column(name = "therapist_id", nullable = false, updatable = false)
  private UUID therapistId;

  @Column(name = "starts_at", nullable = false)
  private Instant startsAt;

  @Column(name = "ends_at", nullable = false)
  private Instant endsAt;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private Kind kind;

  @Column private String note;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  protected AvailabilityException() {}

  public AvailabilityException(
      UUID therapistId, Instant startsAt, Instant endsAt, Kind kind, String note, Instant now) {
    if (!endsAt.isAfter(startsAt)) {
      throw new IllegalArgumentException("An exception must end after it starts");
    }
    this.id = UUID.randomUUID();
    this.therapistId = therapistId;
    this.startsAt = startsAt;
    this.endsAt = endsAt;
    this.kind = kind;
    this.note = note;
    this.createdAt = now;
  }

  /** Identifiers only: the note is the therapist's private business (N7). */
  @Override
  public String toString() {
    return "AvailabilityException[id=" + id + ", kind=" + kind + "]";
  }

  public UUID getId() {
    return id;
  }

  public UUID getTherapistId() {
    return therapistId;
  }

  public Instant getStartsAt() {
    return startsAt;
  }

  public Instant getEndsAt() {
    return endsAt;
  }

  public Kind getKind() {
    return kind;
  }

  public String getNote() {
    return note;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
