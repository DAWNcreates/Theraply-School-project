package com.theraply.scheduling.domain;

import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * A repeating appointment: "every Tuesday at 18:00 until June".
 *
 * <p>The pattern is stored as a local time and a zone, not as an interval, because "every Tuesday
 * at 18:00" must stay at 18:00 after the clocks change. Occurrences are generated up to a rolling
 * horizon rather than all at once, so an open-ended series does not fill the calendar years ahead.
 */
@Entity
@Table(name = "appointment_series")
public class AppointmentSeries {

  public enum Frequency {
    WEEKLY(1),
    BIWEEKLY(2);

    private final int weeks;

    Frequency(int weeks) {
      this.weeks = weeks;
    }

    public int weeks() {
      return weeks;
    }
  }

  public enum Status {
    ACTIVE,
    ENDED
  }

  @Id private UUID id;

  @Column(name = "patient_id", nullable = false, updatable = false)
  private UUID patientId;

  @Column(name = "therapist_id", nullable = false, updatable = false)
  private UUID therapistId;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private Frequency frequency;

  @Column(name = "local_time", nullable = false)
  private LocalTime localTime;

  @Column(nullable = false)
  private String zone;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private SessionFormat format;

  @Column(name = "start_date", nullable = false)
  private LocalDate startDate;

  @Column(name = "until_date")
  private LocalDate untilDate;

  @Column private Integer occurrences;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private Status status = Status.ACTIVE;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected AppointmentSeries() {}

  public AppointmentSeries(
      UUID patientId,
      UUID therapistId,
      Frequency frequency,
      LocalDate startDate,
      LocalTime localTime,
      ZoneId zone,
      SessionFormat format,
      LocalDate untilDate,
      Integer occurrences,
      Instant now) {
    if (untilDate == null && occurrences == null) {
      throw new IllegalArgumentException("A series needs an end date or a number of occurrences");
    }
    this.id = UUID.randomUUID();
    this.patientId = patientId;
    this.therapistId = therapistId;
    this.frequency = frequency;
    this.startDate = startDate;
    this.localTime = localTime;
    this.zone = zone.getId();
    this.format = format;
    this.untilDate = untilDate;
    this.occurrences = occurrences;
    this.createdAt = now;
    this.updatedAt = now;
  }

  /**
   * The start instants this series calls for, up to {@code horizon}.
   *
   * <p>A date whose local time does not exist — the hour lost to a spring-forward — is skipped
   * rather than shifted, and still counts against the occurrence limit, so "ten sessions" does not
   * silently become eleven weeks because one week was unrepresentable.
   */
  public List<Instant> occurrencesUntil(LocalDate horizon) {
    List<Instant> starts = new ArrayList<>();
    LocalDate last = untilDate == null ? horizon : min(untilDate, horizon);
    int limit = occurrences == null ? Integer.MAX_VALUE : occurrences;

    LocalDate date = startDate;
    for (int generated = 0; generated < limit && !date.isAfter(last); generated++) {
      LocalDateTime local = LocalDateTime.of(date, localTime);
      if (local.atZone(ZoneId.of(zone)).toLocalTime().equals(localTime)) {
        starts.add(local.atZone(ZoneId.of(zone)).toInstant());
      }
      date = date.plusWeeks(frequency.weeks());
    }
    return List.copyOf(starts);
  }

  public void end(Instant now) {
    this.status = Status.ENDED;
    this.updatedAt = now;
  }

  private static LocalDate min(LocalDate left, LocalDate right) {
    return left.isBefore(right) ? left : right;
  }

  public UUID getId() {
    return id;
  }

  public UUID getPatientId() {
    return patientId;
  }

  public UUID getTherapistId() {
    return therapistId;
  }

  public Frequency getFrequency() {
    return frequency;
  }

  public LocalTime getLocalTime() {
    return localTime;
  }

  public ZoneId getZone() {
    return ZoneId.of(zone);
  }

  public SessionFormat getFormat() {
    return format;
  }

  public LocalDate getStartDate() {
    return startDate;
  }

  public LocalDate getUntilDate() {
    return untilDate;
  }

  public Integer getOccurrences() {
    return occurrences;
  }

  public Status getStatus() {
    return status;
  }
}
