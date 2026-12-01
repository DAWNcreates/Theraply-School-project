package com.theraply.therapists.application;

import com.theraply.shared.vocabulary.Vocabularies.Approach;
import com.theraply.shared.vocabulary.Vocabularies.Concern;
import com.theraply.shared.vocabulary.Vocabularies.Gender;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import com.theraply.therapists.domain.SessionType;
import com.theraply.therapists.domain.TherapistProfile;
import com.theraply.therapists.infra.TherapistProfileRepository;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Patient-facing discovery (section 5.3). Only verified, accepting therapists with a current
 * licence are ever returned, whatever the filters ask for.
 *
 * <p>Filtering happens in memory over the discoverable set. That is honest for the expected scale
 * (a few hundred therapists) and keeps "discoverable" defined in exactly one place; if the
 * directory grows, this becomes a SQL query with the same semantics and the tests stay as they are.
 */
@Service
public class TherapistDirectory {

  /** Empty collections mean "no constraint". */
  public record SearchCriteria(
      Set<Concern> concerns,
      Set<Approach> approaches,
      Set<String> languages,
      Set<SessionFormat> formats,
      Gender gender,
      Long maxPriceMinor,
      String query) {

    public SearchCriteria {
      concerns = concerns == null ? Set.of() : Set.copyOf(concerns);
      approaches = approaches == null ? Set.of() : Set.copyOf(approaches);
      languages = languages == null ? Set.of() : Set.copyOf(languages);
      formats = formats == null ? Set.of() : Set.copyOf(formats);
    }

    static SearchCriteria none() {
      return new SearchCriteria(null, null, null, null, null, null, null);
    }
  }

  public enum SortBy {
    /** Highest rated first, then most experienced; unrated therapists are not penalised to last. */
    RATING,
    EXPERIENCE,
    PRICE_ASC,
    NAME
  }

  private final TherapistProfileRepository profiles;
  private final Clock clock;

  TherapistDirectory(TherapistProfileRepository profiles, Clock clock) {
    this.profiles = profiles;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public Page<TherapistProfile> search(SearchCriteria criteria, SortBy sortBy, Pageable pageable) {
    LocalDate today = LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC);
    SearchCriteria effective = criteria == null ? SearchCriteria.none() : criteria;

    List<TherapistProfile> matches =
        profiles.findVerifiedAndAccepting().stream()
            .filter(profile -> profile.isDiscoverable(today))
            .filter(profile -> matches(profile, effective))
            .sorted(comparator(sortBy))
            .toList();

    int from = (int) Math.min(pageable.getOffset(), matches.size());
    int to = Math.min(from + pageable.getPageSize(), matches.size());
    return new PageImpl<>(matches.subList(from, to), pageable, matches.size());
  }

  /** All discoverable therapists, for matching (section 6.1). */
  @Transactional(readOnly = true)
  public List<TherapistProfile> discoverable() {
    LocalDate today = LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC);
    return profiles.findVerifiedAndAccepting().stream()
        .filter(profile -> profile.isDiscoverable(today))
        .toList();
  }

  private static boolean matches(TherapistProfile profile, SearchCriteria criteria) {
    if (!criteria.concerns().isEmpty()
        && java.util.Collections.disjoint(profile.getSpecializations(), criteria.concerns())) {
      return false;
    }
    if (!criteria.approaches().isEmpty()
        && java.util.Collections.disjoint(profile.getApproaches(), criteria.approaches())) {
      return false;
    }
    if (!criteria.languages().isEmpty() && !matchesLanguage(profile, criteria.languages())) {
      return false;
    }
    if (!criteria.formats().isEmpty() && !offersAnyFormat(profile, criteria.formats())) {
      return false;
    }
    if (criteria.gender() != null && profile.getGender() != criteria.gender()) {
      return false;
    }
    if (criteria.maxPriceMinor() != null && !withinBudget(profile, criteria.maxPriceMinor())) {
      return false;
    }
    return criteria.query() == null || mentions(profile, criteria.query());
  }

  /** Language tags are compared case-insensitively on the primary subtag ("fr" matches "fr-CA"). */
  private static boolean matchesLanguage(TherapistProfile profile, Set<String> wanted) {
    Set<String> spoken =
        profile.getLanguages().stream()
            .map(TherapistDirectory::primaryLanguage)
            .collect(java.util.stream.Collectors.toSet());
    return wanted.stream().map(TherapistDirectory::primaryLanguage).anyMatch(spoken::contains);
  }

  static String primaryLanguage(String tag) {
    String trimmed = tag.trim().toLowerCase(java.util.Locale.ROOT);
    int dash = trimmed.indexOf('-');
    return dash < 0 ? trimmed : trimmed.substring(0, dash);
  }

  private static boolean offersAnyFormat(TherapistProfile profile, Set<SessionFormat> formats) {
    return profile.getSessionTypes().stream().anyMatch(type -> formats.contains(type.getFormat()));
  }

  private static boolean withinBudget(TherapistProfile profile, long maxPriceMinor) {
    return profile.cheapestSessionType().map(SessionType::getPriceMinor).orElse(Long.MAX_VALUE)
        <= maxPriceMinor;
  }

  private static boolean mentions(TherapistProfile profile, String query) {
    String needle = query.trim().toLowerCase(java.util.Locale.ROOT);
    return contains(profile.getDisplayName(), needle) || contains(profile.getBio(), needle);
  }

  private static boolean contains(String haystack, String needle) {
    return haystack != null && haystack.toLowerCase(java.util.Locale.ROOT).contains(needle);
  }

  /** Every ordering ends with the id, so paging is stable and there is no hidden bias. */
  private static Comparator<TherapistProfile> comparator(SortBy sortBy) {
    Comparator<TherapistProfile> primary =
        switch (sortBy == null ? SortBy.RATING : sortBy) {
          case RATING ->
              Comparator.comparing(
                      TherapistProfile::getAggregateRating,
                      Comparator.nullsLast(Comparator.reverseOrder()))
                  .thenComparing(
                      TherapistProfile::getYearsExperience,
                      Comparator.nullsLast(Comparator.reverseOrder()));
          case EXPERIENCE ->
              Comparator.comparing(
                  TherapistProfile::getYearsExperience,
                  Comparator.nullsLast(Comparator.reverseOrder()));
          case PRICE_ASC ->
              Comparator.comparingLong(
                  profile ->
                      profile
                          .cheapestSessionType()
                          .map(SessionType::getPriceMinor)
                          .orElse(Long.MAX_VALUE));
          case NAME ->
              Comparator.comparing(TherapistProfile::getDisplayName, String.CASE_INSENSITIVE_ORDER);
        };
    return primary.thenComparing(TherapistProfile::getUserId);
  }
}
