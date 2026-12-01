package com.theraply.therapists.domain;

import com.theraply.shared.money.Money;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.Currency;
import java.util.UUID;

/** One thing a therapist offers: a format, a duration and a price. */
@Entity
@Table(name = "therapist_session_type")
public class SessionType {

  @Id private UUID id;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private SessionFormat format;

  @Column(name = "duration_minutes", nullable = false)
  private int durationMinutes;

  /** Minor units, never floating point. */
  @Column(name = "price_minor", nullable = false)
  private long priceMinor;

  @Column(nullable = false, length = 3)
  private String currency;

  protected SessionType() {}

  public SessionType(SessionFormat format, int durationMinutes, Money price) {
    this.id = UUID.randomUUID();
    this.format = format;
    this.durationMinutes = durationMinutes;
    this.priceMinor = price.amountMinor();
    this.currency = price.currencyCode();
  }

  public Money price() {
    return new Money(priceMinor, Currency.getInstance(currency));
  }

  public UUID getId() {
    return id;
  }

  public SessionFormat getFormat() {
    return format;
  }

  public int getDurationMinutes() {
    return durationMinutes;
  }

  public long getPriceMinor() {
    return priceMinor;
  }

  public String getCurrency() {
    return currency;
  }
}
