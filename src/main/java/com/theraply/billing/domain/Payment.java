package com.theraply.billing.domain;

import com.theraply.shared.money.Money;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.Currency;
import java.util.UUID;

/**
 * One charge (section 5.14).
 *
 * <p>Two different idempotency keys, for two different replays. {@code idempotencyKey} is the
 * caller's, so a client retrying a request it never saw the answer to does not pay twice. {@code
 * providerRef} is the gateway's, so a webhook the provider redelivers is not applied twice. Both
 * are unique in the database, because both replays are normal rather than exceptional.
 */
@Entity
@Table(name = "payment")
public class Payment {

  public enum Status {
    PENDING,
    SUCCEEDED,
    FAILED,
    REFUNDED
  }

  public enum Purpose {
    SUBSCRIPTION,
    SESSION
  }

  @Id private UUID id;

  @Column(name = "payer_id", nullable = false, updatable = false)
  private UUID payerId;

  @Column(name = "amount_minor", nullable = false, updatable = false)
  private long amountMinor;

  @Column(nullable = false, updatable = false, length = 3)
  private String currency;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private Status status = Status.PENDING;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, updatable = false)
  private Purpose purpose;

  @Column(name = "subscription_id")
  private UUID subscriptionId;

  @Column(name = "appointment_id")
  private UUID appointmentId;

  @Column(name = "provider_ref")
  private String providerRef;

  @Column(name = "idempotency_key", updatable = false)
  private String idempotencyKey;

  /** A short code, never the gateway's message, which can quote card or address details (N7). */
  @Column(name = "failure_code")
  private String failureCode;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected Payment() {}

  public Payment(
      UUID payerId,
      Money amount,
      Purpose purpose,
      UUID subscriptionId,
      UUID appointmentId,
      String idempotencyKey,
      Instant now) {
    this.id = UUID.randomUUID();
    this.payerId = payerId;
    this.amountMinor = amount.amountMinor();
    this.currency = amount.currencyCode();
    this.purpose = purpose;
    this.subscriptionId = subscriptionId;
    this.appointmentId = appointmentId;
    this.idempotencyKey = idempotencyKey;
    this.createdAt = now;
    this.updatedAt = now;
  }

  public void succeed(String providerRef, Instant now) {
    this.status = Status.SUCCEEDED;
    this.providerRef = providerRef;
    this.updatedAt = now;
  }

  public void fail(String providerRef, String failureCode, Instant now) {
    this.status = Status.FAILED;
    this.providerRef = providerRef;
    this.failureCode = failureCode;
    this.updatedAt = now;
  }

  public void refund(Instant now) {
    this.status = Status.REFUNDED;
    this.updatedAt = now;
  }

  public boolean isSettled() {
    return status != Status.PENDING;
  }

  public Money amount() {
    return new Money(amountMinor, Currency.getInstance(currency));
  }

  /** Identifiers and status only: nothing a gateway sent back belongs in a log line (N7). */
  @Override
  public String toString() {
    return "Payment[id=" + id + ", status=" + status + ", purpose=" + purpose + "]";
  }

  public UUID getId() {
    return id;
  }

  public UUID getPayerId() {
    return payerId;
  }

  public long getAmountMinor() {
    return amountMinor;
  }

  public String getCurrency() {
    return currency;
  }

  public Status getStatus() {
    return status;
  }

  public Purpose getPurpose() {
    return purpose;
  }

  public UUID getSubscriptionId() {
    return subscriptionId;
  }

  public UUID getAppointmentId() {
    return appointmentId;
  }

  public String getProviderRef() {
    return providerRef;
  }

  public String getIdempotencyKey() {
    return idempotencyKey;
  }

  public String getFailureCode() {
    return failureCode;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
