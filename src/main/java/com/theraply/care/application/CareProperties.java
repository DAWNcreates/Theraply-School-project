package com.theraply.care.application;

import com.theraply.care.SharingScope;
import java.util.LinkedHashSet;
import java.util.Set;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Configuration for care relationships.
 *
 * <p>The defaults are only what the client pre-ticks: the patient still confirms them explicitly
 * when starting a relationship, and what is stored is always what they sent (section 5.4).
 *
 * @param defaultScopes the scopes suggested when a relationship starts
 */
@ConfigurationProperties("theraply.care")
public record CareProperties(Set<SharingScope> defaultScopes) {

  public CareProperties {
    defaultScopes =
        defaultScopes == null || defaultScopes.isEmpty()
            ? Set.of(SharingScope.INTAKE, SharingScope.GOALS)
            : new LinkedHashSet<>(defaultScopes);
  }
}
