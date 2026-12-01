package com.theraply.content;

import java.util.UUID;

/** What other modules may ask the content module. */
public interface ContentApi {

  /** Takes an item out of the library as the outcome of a moderation case (section 5.16). */
  void hide(UUID itemId);

  /**
   * Every published item, as the library already shows it.
   *
   * <p>Public text only — this is what any signed-in reader can see — so it is safe material for
   * the semantic recommendations the AI module builds (section 6.0).
   */
  java.util.List<LibraryItem> publishedItems();

  /** Published items by id, in the order asked for; unknown or unpublished ids are dropped. */
  java.util.List<LibraryItem> publishedItems(java.util.List<UUID> itemIds);

  /** One library item's public description. */
  record LibraryItem(
      UUID itemId,
      String title,
      String summary,
      java.util.Set<String> topics,
      String language,
      String type,
      String requiresFeature) {}
}
