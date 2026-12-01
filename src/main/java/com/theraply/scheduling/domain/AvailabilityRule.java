package com.theraply.scheduling.domain;

import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;

/**
 * One weekly window a therapist works, in their own local time.
 *
 * <p>Stored as a day of week plus local times rather than instants: "Tuesdays, 09:00 to 17:00" must
 * still mean that after the clocks change, which it would not if it were pinned to UTC.
 */
@Entity
@Table(name = "availability_rule")
public class AvailabilityRule {

  @Id private UUID id;

  @Column(name = "therapist_id", nullable = false, updatable = false)
  private UUID therapistId;

  @Column(name = "day_of_week", nullable = false)
  private int dayOfWeek;

  @Column(name = "start_local_time", nullable = false)
  private LocalTime startLocalTime;

  @Column(name = "end_local_time", nullable = false)
  private LocalTime endLocalTime;

  @Column(name = "slot_minutes", nullable = false)
  private int slotMinutes;

  @Column(name = "buffer_minutes", nullable = false)
  private int bufferMinutes;

  @ElementCollection(fetch = FetchType.EAGER)
  @CollectionTable(name = "availability_rule_format", joinColumns = @JoinColumn(name = "rule_id"))
  @Column(name = "format")
  @Enumerated(EnumType.STRING)
  private Set<SessionFormat> formats = new LinkedHashSet<>();

  @Column(name = "valid_from")
  private LocalDate validFrom;

  @Column(name = "valid_to")
  private LocalDate validTo;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected AvailabilityRule() {}

  public AvailabilityRule(
      UUID therapistId,
      DayOfWeek dayOfWeek,
      LocalTime startLocalTime,
      LocalTime endLocalTime,
      int slotMinutes,
      int bufferMinutes,
      Set<SessionFormat> formats,
      LocalDate validFrom,
      LocalDate validTo,
      Instant now) {
    if (!endLocalTime.isAfter(startLocalTime)) {
      throw new IllegalArgumentException("A rule must end after it starts");
    }
    this.id = UUID.randomUUID();
    this.therapistId = therapistId;
    this.dayOfWeek = dayOfWeek.getValue();
    this.startLocalTime = startLocalTime;
    this.endLocalTime = endLocalTime;
    this.slotMinutes = slotMinutes;
    this.bufferMinutes = bufferMinutes;
    this.formats = new LinkedHashSet<>(formats);
    this.validFrom = validFrom;
    this.validTo = validTo;
    this.createdAt = now;
    this.updatedAt = now;
  }

  /** Whether this rule offers {@code format} on {@code date}. */
  public boolean appliesOn(LocalDate date, SessionFormat format) {
    if (date.getDayOfWeek().getValue() != dayOfWeek) {
      return false;
    }
    if (validFrom != null && date.isBefore(validFrom)) {
      return false;
    }
    if (validTo != null && date.isAfter(validTo)) {
      return false;
    }
    return format == null || formats.contains(format);
  }

  public UUID getId() {
    return id;
  }

  public UUID getTherapistId() {
    return therapistId;
  }

  public DayOfWeek getDayOfWeek() {
    return DayOfWeek.of(dayOfWeek);
  }

  public LocalTime getStartLocalTime() {
    return startLocalTime;
  }

  public LocalTime getEndLocalTime() {
    return endLocalTime;
  }

  public int getSlotMinutes() {
    return slotMinutes;
  }

  public int getBufferMinutes() {
    return bufferMinutes;
  }

  public Set<SessionFormat> getFormats() {
    return Set.copyOf(formats);
  }

  public LocalDate getValidFrom() {
    return validFrom;
  }

  public LocalDate getValidTo() {
    return validTo;
  }
}
