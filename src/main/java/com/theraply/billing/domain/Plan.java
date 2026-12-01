package com.theraply.billing.domain;

import com.theraply.billing.Feature;
import com.theraply.shared.money.Money;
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
import java.time.Instant;
import java.time.Period;
import java.util.Currency;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;

/**
 * A named bundle of features at a price (section 5.14).
 *
 * <p>This is the whole of the business model as code: what it grants, what it costs, how often. A
 * student plan, a premium AI tier and a pay-per-session arrangement differ only in their rows.
 */
@Entity
@Table(name = "plan")
public class Plan {

  /** How often the plan renews. NONE covers a one-off purchase or a free plan. */
  public enum Interval {
    NONE,
    MONTHLY,
    YEARLY;

    /** How long one period lasts, or empty when the plan does not renew. */
    public java.util.Optional<Period> period() {
      return switch (this) {
        case NONE -> java.util.Optional.empty();
        case MONTHLY -> java.util.Optional.of(Period.ofMonths(1));
        case YEARLY -> java.util.Optional.of(Period.ofYears(1));
      };
    }
  }

  public enum Audience {
    PATIENT,
    STUDENT,
    ORGANIZATION
  }

  @Id private UUID id;

  @Column(nullable = false, updatable = false, unique = true)
  private String code;

  @Column(nullable = false)
  private String name;

  @Column(name = "price_minor", nullable = false)
  private long priceMinor;

  @Column(nullable = false, length = 3)
  private String currency;

  @Enumerated(EnumType.STRING)
  @Column(name = "interval", nullable = false)
  private Interval interval;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private Audience audience;

  @ElementCollection(fetch = FetchType.EAGER)
  @CollectionTable(name = "plan_feature", joinColumns = @JoinColumn(name = "plan_id"))
  @Column(name = "feature")
  private Set<String> features = new LinkedHashSet<>();

  @Column(nullable = false)
  private boolean active = true;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected Plan() {}

  public Plan(
      String code,
      String name,
      Money price,
      Interval interval,
      Audience audience,
      Set<Feature> features,
      Instant now) {
    this.id = UUID.randomUUID();
    this.code = code;
    this.name = name;
    this.priceMinor = price.amountMinor();
    this.currency = price.currencyCode();
    this.interval = interval;
    this.audience = audience;
    this.features = new LinkedHashSet<>(features.stream().map(Feature::code).toList());
    this.createdAt = now;
    this.updatedAt = now;
  }

  public Money price() {
    return new Money(priceMinor, Currency.getInstance(currency));
  }

  /**
   * The features this plan grants. Codes that no longer map to a {@link Feature} are dropped rather
   * than throwing: an old row must not break a read after a feature is retired.
   */
  public Set<Feature> features() {
    Set<Feature> resolved = new LinkedHashSet<>();
    features.forEach(code -> Feature.fromCode(code).ifPresent(resolved::add));
    return resolved;
  }

  public void deactivate(Instant now) {
    this.active = false;
    this.updatedAt = now;
  }

  public boolean isFree() {
    return priceMinor == 0;
  }

  public UUID getId() {
    return id;
  }

  public String getCode() {
    return code;
  }

  public String getName() {
    return name;
  }

  public long getPriceMinor() {
    return priceMinor;
  }

  public String getCurrency() {
    return currency;
  }

  public Interval getInterval() {
    return interval;
  }

  public Audience getAudience() {
    return audience;
  }

  public boolean isActive() {
    return active;
  }
}
