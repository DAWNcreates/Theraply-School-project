package com.theraply.content.application;

import com.theraply.billing.EntitlementService;
import com.theraply.billing.Feature;
import com.theraply.content.domain.ContentItem;
import com.theraply.content.domain.ContentProgress;
import com.theraply.content.infra.ContentItemRepository;
import com.theraply.content.infra.ContentProgressRepository;
import com.theraply.patients.PatientsApi;
import com.theraply.shared.error.NotFoundException;
import java.time.Clock;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import org.springframework.data.domain.Limit;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The content library (section 5.12).
 *
 * <p>Patients see published items only. An item marked as needing a paid feature is still listed —
 * hiding it would make the library look emptier than it is — but its body is withheld until the
 * reader is entitled, and the response says so.
 *
 * <p>Recommendation here is rule-based: topics drawn from the patient's own concerns and goals.
 * Phase 10 adds a semantic version; this stays as the fallback, because a recommendation engine
 * that is down should degrade to something sensible rather than to nothing.
 */
@Service
public class ContentService {

  /** An item plus whether this reader may open it. */
  public record VisibleItem(ContentItem item, boolean unlocked) {}

  private static final int DEFAULT_LIMIT = 50;

  private final ContentItemRepository items;
  private final ContentProgressRepository progress;
  private final EntitlementService entitlements;
  private final PatientsApi patients;
  private final Clock clock;

  ContentService(
      ContentItemRepository items,
      ContentProgressRepository progress,
      EntitlementService entitlements,
      PatientsApi patients,
      Clock clock) {
    this.items = items;
    this.progress = progress;
    this.entitlements = entitlements;
    this.patients = patients;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public List<VisibleItem> search(
      UUID userId,
      String language,
      ContentItem.Type type,
      String topic,
      String query,
      Integer limit) {

    List<ContentItem> found =
        items.search(
            ContentItem.Status.PUBLISHED,
            blankToNull(language),
            type,
            blankToNull(topic),
            likePattern(query),
            Limit.of(limit == null || limit <= 0 ? DEFAULT_LIMIT : Math.min(limit, 200)));

    return found.stream().map(item -> new VisibleItem(item, isUnlocked(userId, item))).toList();
  }

  /**
   * One item. The body is withheld from the caller when it is premium and they are not entitled —
   * the caller decides how to present that, but it never receives the text.
   */
  @Transactional(readOnly = true)
  public VisibleItem read(UUID userId, UUID itemId) {
    ContentItem item =
        items.findById(itemId).filter(ContentItem::isPublished).orElseThrow(NotFoundException::new);
    return new VisibleItem(item, isUnlocked(userId, item));
  }

  /**
   * Rule-based recommendations: the patient's concerns and goals become topics.
   *
   * <p>Falls back to the newest published items when the patient has no profile yet, so a new
   * account is not shown an empty library.
   */
  @Transactional(readOnly = true)
  public List<VisibleItem> recommended(UUID patientId, String language, Integer limit) {
    Limit cap = Limit.of(limit == null || limit <= 0 ? 10 : Math.min(limit, 50));
    List<String> topics = topicsFor(patientId);

    List<ContentItem> found =
        topics.isEmpty()
            ? items.search(
                ContentItem.Status.PUBLISHED, blankToNull(language), null, null, "%", cap)
            : items.findByTopics(ContentItem.Status.PUBLISHED, topics, blankToNull(language), cap);

    return found.stream().map(item -> new VisibleItem(item, isUnlocked(patientId, item))).toList();
  }

  /**
   * A never-null LIKE pattern. A null search parameter reaches Postgres untyped (as bytea), which
   * makes {@code lower(...)} fail, so "no query" is expressed as a pattern that matches everything.
   */
  static String likePattern(String query) {
    if (query == null || query.isBlank()) {
      return "%";
    }
    String escaped =
        query
            .strip()
            .toLowerCase(java.util.Locale.ROOT)
            .replace("!", "!!")
            .replace("%", "!%")
            .replace("_", "!_");
    return "%" + escaped + "%";
  }

  /** Records how far through an item someone got. Progress only ever moves forward. */
  @Transactional
  public ContentProgress recordProgress(UUID userId, UUID itemId, int percent) {
    items.findById(itemId).filter(ContentItem::isPublished).orElseThrow(NotFoundException::new);

    return progress
        .findById(new ContentProgress.Id(itemId, userId))
        .map(
            existing -> {
              existing.record(percent, clock.instant());
              return progress.save(existing);
            })
        .orElseGet(
            () -> progress.save(new ContentProgress(itemId, userId, percent, clock.instant())));
  }

  @Transactional(readOnly = true)
  public List<ContentProgress> progressOf(UUID userId) {
    return progress.findByIdUserId(userId);
  }

  // --- authoring ---

  @Transactional
  public ContentItem create(
      UUID authorId,
      ContentItem.Type type,
      String title,
      String summary,
      String body,
      String url,
      String language,
      Set<String> topics,
      Integer durationMinutes,
      String requiresFeature) {

    return items.save(
        new ContentItem(
            type,
            title,
            summary,
            body,
            url,
            language,
            normalise(topics),
            durationMinutes,
            requiresFeature,
            authorId,
            clock.instant()));
  }

  @Transactional
  public ContentItem publish(UUID itemId) {
    ContentItem item = items.findById(itemId).orElseThrow(NotFoundException::new);
    item.publish(clock.instant());
    return items.save(item);
  }

  @Transactional
  public ContentItem archive(UUID itemId) {
    ContentItem item = items.findById(itemId).orElseThrow(NotFoundException::new);
    item.archive(clock.instant());
    return items.save(item);
  }

  @Transactional(readOnly = true)
  public ContentItem require(UUID itemId) {
    return items.findById(itemId).orElseThrow(NotFoundException::new);
  }

  /** Whether this reader may open the item: free items always, premium ones by entitlement. */
  private boolean isUnlocked(UUID userId, ContentItem item) {
    if (!item.isPremium()) {
      return true;
    }
    return Feature.fromCode(item.getRequiresFeature())
        .map(feature -> entitlements.canUse(userId, feature))
        // An item requiring a feature this build does not know about stays locked (fail closed).
        .orElse(false);
  }

  /** Topics from what the patient said they are dealing with and working towards. */
  private List<String> topicsFor(UUID patientId) {
    return patients
        .currentSnapshot(patientId)
        .map(
            snapshot -> {
              Set<String> topics = new LinkedHashSet<>();
              snapshot.concerns().forEach(concern -> topics.add(topicOf(concern.name())));
              snapshot.goals().forEach(goal -> topics.add(topicOf(goal.name())));
              return new ArrayList<>(topics);
            })
        .map(list -> (List<String>) list)
        .orElseGet(List::of);
  }

  /** Vocabulary terms are {@code SCREAMING_SNAKE}; content topics are lower-case words. */
  private static String topicOf(String vocabularyTerm) {
    return vocabularyTerm.toLowerCase(Locale.ROOT).replace('_', '-');
  }

  private static Set<String> normalise(Set<String> topics) {
    Set<String> normalised = new LinkedHashSet<>();
    if (topics != null) {
      topics.forEach(topic -> normalised.add(topic.trim().toLowerCase(Locale.ROOT)));
    }
    return normalised;
  }

  private static String blankToNull(String value) {
    return value == null || value.isBlank() ? null : value;
  }
}
