package com.theraply.safety.domain;

import com.theraply.safety.RiskLevel;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * The deterministic first layer of assessment (section 6.4): fast, auditable, and the floor the
 * classifier can raise but never lower.
 *
 * <p>Pure, with no Spring and no I/O, so its behaviour is a function of the lexicon it was given.
 * The lexicon shipped with the application is a placeholder of synthetic markers — see {@code
 * safety/lexicon.json}. The mechanism is engineering; the words are clinical and are not written
 * here. {@code TODO(clinical-review)}.
 *
 * <p>Matching is case- and accent-insensitive and respects word boundaries, so an entry does not
 * fire inside an unrelated longer word. Unknown languages fall back to checking every language's
 * entries: a patient writing in a language the lexicon does not list should not be assessed as
 * silent.
 */
public final class RuleLayer {

  /** One lexicon entry. */
  public record Entry(String term, RiskLevel level, String category) {}

  /** What the rules found: the highest level and the categories that contributed. */
  public record Result(RiskLevel level, List<String> categories) {}

  private record Compiled(Pattern pattern, RiskLevel level, String category) {}

  private final String version;
  private final Map<String, List<Compiled>> byLanguage;

  public RuleLayer(String version, Map<String, List<Entry>> entriesByLanguage) {
    this.version = version;
    this.byLanguage =
        entriesByLanguage.entrySet().stream()
            .collect(
                java.util.stream.Collectors.toMap(
                    e -> e.getKey().toLowerCase(Locale.ROOT),
                    e -> e.getValue().stream().map(RuleLayer::compile).toList()));
  }

  public Result evaluate(String text, String language) {
    if (text == null || text.isBlank()) {
      return new Result(RiskLevel.NONE, List.of());
    }
    String normalised = normalise(text);

    RiskLevel level = RiskLevel.NONE;
    Set<String> categories = new LinkedHashSet<>();
    for (Compiled entry : entriesFor(language)) {
      if (entry.pattern().matcher(normalised).find()) {
        level = level.max(entry.level());
        categories.add(entry.category());
      }
    }
    return new Result(level, List.copyOf(categories));
  }

  public String version() {
    return version;
  }

  private List<Compiled> entriesFor(String language) {
    String primary = primary(language);
    List<Compiled> entries = byLanguage.get(primary);
    if (entries != null) {
      return entries;
    }
    List<Compiled> all = new ArrayList<>();
    byLanguage.values().forEach(all::addAll);
    return all;
  }

  private static Compiled compile(Entry entry) {
    String term = Pattern.quote(normalise(entry.term()));
    // Word boundaries that also treat hyphens as part of a word, so a marker is matched whole.
    Pattern pattern = Pattern.compile("(?<![\\p{L}\\p{N}-])" + term + "(?![\\p{L}\\p{N}-])");
    return new Compiled(pattern, entry.level(), entry.category());
  }

  /** Lower case with accents removed, so "élevé" and "eleve" match the same entry. */
  static String normalise(String text) {
    String decomposed = Normalizer.normalize(text, Normalizer.Form.NFD);
    return decomposed.replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT);
  }

  private static String primary(String language) {
    if (language == null || language.isBlank()) {
      return "";
    }
    String lower = language.toLowerCase(Locale.ROOT);
    int dash = lower.indexOf('-');
    return dash < 0 ? lower : lower.substring(0, dash);
  }
}
