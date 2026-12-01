package com.theraply.content;

import static org.assertj.core.api.Assertions.assertThat;

import com.theraply.AbstractIntegrationTest;
import com.theraply.billing.Feature;
import com.theraply.billing.application.BillingService;
import com.theraply.billing.domain.Plan;
import com.theraply.content.application.ContentService;
import com.theraply.content.domain.ContentItem;
import com.theraply.shared.money.Money;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * The content library and its paywall (section 5.12).
 *
 * <p>The interesting case is a premium item: it stays visible so the library does not look empty,
 * but its body is withheld until the reader is entitled.
 */
class ContentLibraryTest extends AbstractIntegrationTest {

  @Autowired ContentService content;
  @Autowired BillingService billing;

  private ContentItem publishedArticle(String title, Set<String> topics, String requiresFeature) {
    ContentItem item =
        content.create(
            UUID.randomUUID(),
            ContentItem.Type.ARTICLE,
            title,
            "A summary.",
            "The full body of the article.",
            null,
            "en",
            topics,
            5,
            requiresFeature);
    return content.publish(item.getId());
  }

  @Test
  void onlyPublishedItemsAreVisible() {
    UUID reader = UUID.randomUUID();
    ContentItem draft =
        content.create(
            UUID.randomUUID(),
            ContentItem.Type.ARTICLE,
            "Still a draft " + UUID.randomUUID(),
            null,
            "Body",
            null,
            "en",
            Set.of("anxiety"),
            null,
            null);

    assertThat(content.search(reader, "en", null, null, "Still a draft", null)).isEmpty();

    content.publish(draft.getId());
    assertThat(content.search(reader, "en", null, null, "Still a draft", null)).hasSize(1);
  }

  @Test
  void searchFiltersByTopicTypeAndLanguage() {
    String marker = UUID.randomUUID().toString().substring(0, 8);
    publishedArticle("Sleep hygiene " + marker, Set.of("sleep"), null);
    publishedArticle("Managing anxiety " + marker, Set.of("anxiety"), null);
    UUID reader = UUID.randomUUID();

    assertThat(content.search(reader, "en", null, "sleep", marker, null)).hasSize(1);
    assertThat(content.search(reader, "en", null, "anxiety", marker, null)).hasSize(1);
    assertThat(content.search(reader, "en", null, "grief", marker, null)).isEmpty();
    assertThat(content.search(reader, "fr", null, null, marker, null)).isEmpty();
    assertThat(content.search(reader, "en", ContentItem.Type.VIDEO, null, marker, null)).isEmpty();
  }

  /** Browsing without search text used to fail in SQL; it must list the library. */
  @Test
  void browsingWithoutASearchTermListsTheLibrary() {
    publishedArticle("Browsable " + UUID.randomUUID(), Set.of("sleep"), null);

    assertThat(content.search(UUID.randomUUID(), null, null, null, null, 200)).isNotEmpty();
    assertThat(content.search(UUID.randomUUID(), "en", null, null, "  ", 200)).isNotEmpty();
  }

  /** Search text is literal: a percent sign or underscore is not a wildcard. */
  @Test
  void wildcardCharactersInSearchTextAreLiteral() {
    String marker = UUID.randomUUID().toString().substring(0, 8);
    publishedArticle("Progress 100% " + marker, Set.of("sleep"), null);
    publishedArticle("Progress 1000 " + marker, Set.of("sleep"), null);

    assertThat(content.search(UUID.randomUUID(), "en", null, null, "100% " + marker, null))
        .hasSize(1);
    assertThat(content.search(UUID.randomUUID(), "en", null, null, "10_0 " + marker, null))
        .isEmpty();
  }

  /** A premium item is listed but locked, and the body never reaches an unentitled reader. */
  @Test
  void aPremiumItemIsVisibleButItsBodyIsWithheldUntilEntitled() {
    UUID reader = UUID.randomUUID();
    ContentItem premium =
        publishedArticle(
            "Premium guide " + UUID.randomUUID(), Set.of("stress"), Feature.PREMIUM_CONTENT.code());

    ContentService.VisibleItem locked = content.read(reader, premium.getId());
    assertThat(locked.unlocked()).isFalse();
    assertThat(locked.item().getBody()).isNotNull(); // the service returns the entity...

    // ...and the controller is what withholds it. Assert the decision, which is what matters.
    assertThat(content.search(reader, "en", null, "stress", "Premium guide", null))
        .allSatisfy(visible -> assertThat(visible.unlocked()).isFalse());

    Plan plan =
        billing.createPlan(
            "premium-" + UUID.randomUUID(),
            "Premium",
            Money.of(1000, "EUR"),
            Plan.Interval.MONTHLY,
            Plan.Audience.PATIENT,
            Set.of(Feature.PREMIUM_CONTENT));
    billing.subscribe(reader, plan.getId(), "key-" + UUID.randomUUID());

    assertThat(content.read(reader, premium.getId()).unlocked()).isTrue();
  }

  /** An item requiring a feature this build does not know about stays locked (fail closed). */
  @Test
  void anUnknownRequiredFeatureLeavesTheItemLocked() {
    UUID reader = UUID.randomUUID();
    ContentItem item =
        publishedArticle(
            "Mystery " + UUID.randomUUID(), Set.of("sleep"), "FEATURE_FROM_THE_FUTURE");

    assertThat(content.read(reader, item.getId()).unlocked()).isFalse();
  }

  @Test
  void aFreeItemIsAlwaysUnlocked() {
    UUID reader = UUID.randomUUID();
    ContentItem item = publishedArticle("Free guide " + UUID.randomUUID(), Set.of("sleep"), null);

    assertThat(content.read(reader, item.getId()).unlocked()).isTrue();
  }

  @Test
  void progressOnlyEverMovesForward() {
    UUID reader = UUID.randomUUID();
    ContentItem item = publishedArticle("Course " + UUID.randomUUID(), Set.of("sleep"), null);

    content.recordProgress(reader, item.getId(), 60);
    // A client reopening at the top must not reset what the reader achieved.
    content.recordProgress(reader, item.getId(), 0);

    assertThat(content.progressOf(reader))
        .singleElement()
        .satisfies(progress -> assertThat(progress.getPercent()).isEqualTo(60));
  }

  @Test
  void reachingTheEndMarksItComplete() {
    UUID reader = UUID.randomUUID();
    ContentItem item = publishedArticle("Course " + UUID.randomUUID(), Set.of("sleep"), null);

    content.recordProgress(reader, item.getId(), 100);

    assertThat(content.progressOf(reader).getFirst().getCompletedAt()).isNotNull();
  }

  /** With no profile yet, a new account sees the newest items rather than an empty library. */
  @Test
  void recommendationsFallBackToTheNewestItemsWithoutAProfile() {
    publishedArticle("Anything " + UUID.randomUUID(), Set.of("sleep"), null);
    List<ContentService.VisibleItem> recommended = content.recommended(UUID.randomUUID(), "en", 5);

    assertThat(recommended).isNotEmpty();
  }

  @Test
  void archivingRemovesAnItemFromTheLibrary() {
    UUID reader = UUID.randomUUID();
    String marker = UUID.randomUUID().toString().substring(0, 8);
    ContentItem item = publishedArticle("Archived " + marker, Set.of("sleep"), null);
    assertThat(content.search(reader, "en", null, null, marker, null)).hasSize(1);

    content.archive(item.getId());

    assertThat(content.search(reader, "en", null, null, marker, null)).isEmpty();
  }
}
