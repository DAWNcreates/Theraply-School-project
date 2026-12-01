package com.theraply.content.infra;

import com.theraply.content.ContentApi;
import com.theraply.content.application.ContentService;
import com.theraply.content.domain.ContentItem;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Serves the content module's public API. */
@Service
class ContentApiAdapter implements ContentApi {

  private final ContentService content;
  private final ContentItemRepository items;

  ContentApiAdapter(ContentService content, ContentItemRepository items) {
    this.content = content;
    this.items = items;
  }

  @Override
  public void hide(UUID itemId) {
    content.archive(itemId);
  }

  @Override
  @Transactional(readOnly = true)
  public List<LibraryItem> publishedItems() {
    return items.findAll().stream()
        .filter(ContentItem::isPublished)
        .map(ContentApiAdapter::toItem)
        .toList();
  }

  @Override
  @Transactional(readOnly = true)
  public List<LibraryItem> publishedItems(List<UUID> itemIds) {
    var byId =
        items.findAllById(itemIds).stream()
            .filter(ContentItem::isPublished)
            .collect(java.util.stream.Collectors.toMap(ContentItem::getId, item -> item));
    return itemIds.stream()
        .map(byId::get)
        .filter(java.util.Objects::nonNull)
        .map(ContentApiAdapter::toItem)
        .toList();
  }

  private static LibraryItem toItem(ContentItem item) {
    return new LibraryItem(
        item.getId(),
        item.getTitle(),
        item.getSummary(),
        item.getTopics(),
        item.getLanguage(),
        item.getType().name(),
        item.getRequiresFeature());
  }
}
