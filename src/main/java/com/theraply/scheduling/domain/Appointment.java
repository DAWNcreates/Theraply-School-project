package com.theraply.scheduling.domain;

import com.theraply.scheduling.AppointmentStatus;
import com.theraply.shared.money.Money;
import com.theraply.shared.privacy.Sensitive;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.time.ZoneId;
import java.util.Currency;
import java.util.UUID;

/**
 * One booked session.
 *
 * <p>The price is a snapshot taken when it was booked: a therapist raising their rates must not
 * retroactively change what an already-booked session costs. The patient's zone is stored because
 * reminders and calendar entries have to read correctly for them, not for the server.
 */
@Entity
@Table(name = "appointment")
@Sensitive // a cancellation reason is free text written by a person
public class Appointment {

  @Id private UUID id;

  @Column(name = "patient_id", nullable = false, updatable = false)
  private UUID patientId;

  @Column(name = "therapist_id", nullable = false, updatable = false)
  private UUID therapistId;

  @Column(name = "starts_at", nullable = false)
  private Instant startsAt;

  @Column(name = "ends_at", nullable = false)
  private Instant endsAt;

  @Column(name = "patient_zone", nullable = false)
  private String patientZone;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private SessionFormat format;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private AppointmentStatus status;

  @Column(name = "series_id")
  private UUID seriesId;

  @Column(name = "cancelled_by")
  private UUID cancelledBy;

  @Column(name = "cancel_reason")
  private String cancelReason;

  @Column(name = "price_minor", nullable = false)
  private long priceMinor;

  @Column(nullable = false, length = 3)
  private String currency;

  @Column(name = "reschedule_count", nullable = false)
  private int rescheduleCount;

  @Column(name = "confirmed_at")
  private Instant confirmedAt;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected Appointment() {}

  public Appointment(
      UUID patientId,
      UUID therapistId,
      Instant startsAt,
      Instant endsAt,
      ZoneId patientZone,
      SessionFormat format,
      Money price,
      boolean autoConfirm,
      UUID seriesId,
      Instant now) {
    if (!endsAt.isAfter(startsAt)) {
      throw new IllegalArgumentException("An appointment must end after it starts");
    }
    this.id = UUID.randomUUID();
    this.patientId = patientId;
    this.therapistId = therapistId;
    this.startsAt = startsAt;
    this.endsAt = endsAt;
    this.patientZone = patientZone.getId();
    this.format = format;
    this.status = autoConfirm ? AppointmentStatus.CONFIRMED : AppointmentStatus.REQUESTED;
    this.confirmedAt = autoConfirm ? now : null;
    this.priceMinor = price.amountMinor();
    this.currency = price.currencyCode();
    this.seriesId = seriesId;
    this.createdAt = now;
    this.updatedAt = now;
  }

  /**
   * Applies a status change.
   *
   * @throws IllegalStateException when the transition is not in the table
   */
  private void transitionTo(AppointmentStatus target, Instant now) {
    if (!status.canTransitionTo(target)) {
      throw new IllegalStateException(
          "Cannot move an appointment from " + status + " to " + target);
    }
    this.status = target;
    this.updatedAt = now;
  }

  public void confirm(Instant now) {
    transitionTo(AppointmentStatus.CONFIRMED, now);
    this.confirmedAt = now;
  }

  public void cancel(UUID cancelledBy, String reason, Instant now) {
    transitionTo(AppointmentStatus.CANCELLED, now);
    this.cancelledBy = cancelledBy;
    this.cancelReason = reason;
  }

  /** Marks this appointment as superseded; the replacement is a separate row. */
  public void markRescheduled(Instant now) {
    transitionTo(AppointmentStatus.RESCHEDULED, now);
  }

  public void complete(Instant now) {
    transitionTo(AppointmentStatus.COMPLETED, now);
  }

  public void markNoShow(Instant now) {
    transitionTo(AppointmentStatus.NO_SHOW, now);
  }

  /** Carried across a reschedule so the per-appointment limit cannot be reset by rescheduling. */
  public void inheritRescheduleCount(int previous) {
    this.rescheduleCount = previous + 1;
  }

  public boolean involves(UUID userId) {
    return patientId.equals(userId) || therapistId.equals(userId);
  }

  public Money price() {
    return new Money(priceMinor, Currency.getInstance(currency));
  }

  /** Identifiers and times only: the cancellation reason is free text (N7). */
  @Override
  public String toString() {
    return "Appointment[id=" + id + ", status=" + status + ", startsAt=" + startsAt + "]";
  }

  // --- accessors ---

  public UUID getId() {
    return id;
  }

  public UUID getPatientId() {
    return patientId;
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

  public ZoneId getPatientZone() {
    return ZoneId.of(patientZone);
  }

  public SessionFormat getFormat() {
    return format;
  }

  public AppointmentStatus getStatus() {
    return status;
  }

  public UUID getSeriesId() {
    return seriesId;
  }

  public UUID getCancelledBy() {
    return cancelledBy;
  }

  public String getCancelReason() {
    return cancelReason;
  }

  public int getRescheduleCount() {
    return rescheduleCount;
  }

  public Instant getConfirmedAt() {
    return confirmedAt;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
