package com.theraply.shared.money;

import java.util.Currency;
import java.util.Objects;

/**
 * An amount in minor units (cents, centimes) plus its ISO-4217 currency. Never floating point:
 * money is counted, not measured.
 *
 * @param amountMinor how many minor units, so 25.00 EUR is {@code 2500}
 */
public record Money(long amountMinor, Currency currency) {

  public Money {
    Objects.requireNonNull(currency, "currency");
    if (amountMinor < 0) {
      throw new IllegalArgumentException("amountMinor must not be negative");
    }
  }

  public static Money of(long amountMinor, String currencyCode) {
    return new Money(amountMinor, Currency.getInstance(currencyCode));
  }

  public String currencyCode() {
    return currency.getCurrencyCode();
  }

  public Money plus(Money other) {
    requireSameCurrency(other);
    return new Money(amountMinor + other.amountMinor, currency);
  }

  public Money minus(Money other) {
    requireSameCurrency(other);
    return new Money(amountMinor - other.amountMinor, currency);
  }

  public boolean isGreaterThan(Money other) {
    requireSameCurrency(other);
    return amountMinor > other.amountMinor;
  }

  private void requireSameCurrency(Money other) {
    if (!currency.equals(other.currency)) {
      throw new IllegalArgumentException(
          "Cannot combine "
              + currency.getCurrencyCode()
              + " with "
              + other.currency.getCurrencyCode());
    }
  }

  @Override
  public String toString() {
    return amountMinor + " " + currency.getCurrencyCode();
  }
}
