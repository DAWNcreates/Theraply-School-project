package com.theraply.billing.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.io.Serializable;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/**
 * The smaller billing records: invoices, organisations and their members, and the webhook log.
 *
 * <p>Grouped because each is a handful of fields with no behaviour. Unlike repositories, nested
 * {@code @Entity} classes are found by Hibernate's scanner without trouble.
 */
public final class BillingEntities {

  private BillingEntities() {}

  /** A record of what was charged, for the payer to download. */
  @Entity
  @Table(name = "invoice")
  public static class Invoice {

    @Id private UUID id;

    @Column(name = "payer_id", nullable = false, updatable = false)
    private UUID payerId;

    @Column(nullable = false, updatable = false, unique = true)
    private String number;

    @Column(name = "amount_minor", nullable = false, updatable = false)
    private long amountMinor;

    @Column(nullable = false, updatable = false, length = 3)
    private String currency;

    @Column(name = "payment_id", updatable = false)
    private UUID paymentId;

    @Column(name = "issued_at", nullable = false, updatable = false)
    private Instant issuedAt;

    protected Invoice() {}

    public Invoice(
        UUID payerId,
        String number,
        long amountMinor,
        String currency,
        UUID paymentId,
        Instant now) {
      this.id = UUID.randomUUID();
      this.payerId = payerId;
      this.number = number;
      this.amountMinor = amountMinor;
      this.currency = currency;
      this.paymentId = paymentId;
      this.issuedAt = now;
    }

    public UUID getId() {
      return id;
    }

    public UUID getPayerId() {
      return payerId;
    }

    public String getNumber() {
      return number;
    }

    public long getAmountMinor() {
      return amountMinor;
    }

    public String getCurrency() {
      return currency;
    }

    public UUID getPaymentId() {
      return paymentId;
    }

    public Instant getIssuedAt() {
      return issuedAt;
    }
  }

  /** A university or employer whose plan covers its members. */
  @Entity
  @Table(name = "organization")
  public static class Organization {

    @Id private UUID id;

    @Column(nullable = false)
    private String name;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected Organization() {}

    public Organization(String name, Instant now) {
      this.id = UUID.randomUUID();
      this.name = name;
      this.createdAt = now;
    }

    public UUID getId() {
      return id;
    }

    public String getName() {
      return name;
    }

    public Instant getCreatedAt() {
      return createdAt;
    }
  }

  /** Membership, which is what makes an organisation plan entitle a person. */
  @Entity
  @Table(name = "organization_member")
  public static class OrganizationMember {

    @Embeddable
    public record Id(
        @Column(name = "organization_id") UUID organizationId,
        @Column(name = "user_id") UUID userId)
        implements Serializable {

      public Id {
        Objects.requireNonNull(organizationId, "organizationId");
        Objects.requireNonNull(userId, "userId");
      }
    }

    @EmbeddedId private Id id;

    @Column(name = "joined_at", nullable = false)
    private Instant joinedAt;

    protected OrganizationMember() {}

    public OrganizationMember(UUID organizationId, UUID userId, Instant now) {
      this.id = new Id(organizationId, userId);
      this.joinedAt = now;
    }

    public Id getId() {
      return id;
    }

    public UUID getOrganizationId() {
      return id.organizationId();
    }

    public UUID getUserId() {
      return id.userId();
    }

    public Instant getJoinedAt() {
      return joinedAt;
    }
  }

  /**
   * Every webhook the gateway sends, written down before it is acted on.
   *
   * <p>The unique {@code (provider, eventId)} is what makes replay harmless: a redelivery finds the
   * row already there and stops, rather than applying the same state change twice.
   */
  @Entity
  @Table(name = "billing_webhook_event")
  public static class WebhookEvent {

    @Id private UUID id;

    @Column(nullable = false, updatable = false)
    private String provider;

    @Column(name = "event_id", nullable = false, updatable = false)
    private String eventId;

    @Column(name = "event_type", nullable = false, updatable = false)
    private String eventType;

    @Column(nullable = false, updatable = false, columnDefinition = "jsonb")
    @org.hibernate.annotations.JdbcTypeCode(org.hibernate.type.SqlTypes.JSON)
    private String payload;

    @Column(name = "processed_at")
    private Instant processedAt;

    @Column(name = "received_at", nullable = false, updatable = false)
    private Instant receivedAt;

    protected WebhookEvent() {}

    public WebhookEvent(
        String provider, String eventId, String eventType, String payload, Instant now) {
      this.id = UUID.randomUUID();
      this.provider = provider;
      this.eventId = eventId;
      this.eventType = eventType;
      this.payload = payload;
      this.receivedAt = now;
    }

    public void markProcessed(Instant now) {
      this.processedAt = now;
    }

    public boolean isProcessed() {
      return processedAt != null;
    }

    public UUID getId() {
      return id;
    }

    public String getProvider() {
      return provider;
    }

    public String getEventId() {
      return eventId;
    }

    public String getEventType() {
      return eventType;
    }

    public String getPayload() {
      return payload;
    }

    public Instant getProcessedAt() {
      return processedAt;
    }

    public Instant getReceivedAt() {
      return receivedAt;
    }
  }
}
