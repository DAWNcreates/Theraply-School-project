package com.theraply.content.api;

import com.theraply.content.application.ContentService;
import com.theraply.content.domain.ContentItem;
import com.theraply.shared.security.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * The content library (section 5.12).
 *
 * <p>Reading is open to any signed-in user; authoring is administrators only. A premium item is
 * listed to everyone but its body is withheld from anyone not entitled, and {@code unlocked} says
 * which it is — so a client can show a paywall rather than a mysterious blank.
 */
@RestController
@RequestMapping("/api/v1/content")
@PreAuthorize("isAuthenticated()")
@Validated
@Tag(name = "Content")
class ContentController {

  @Schema(
      description =
          "A library item. When `unlocked` is false the body is withheld and a paid plan is needed.")
  record ContentResponse(
      UUID itemId,
      ContentItem.Type type,
      String title,
      String summary,
      String body,
      String url,
      String language,
      Set<String> topics,
      Integer durationMinutes,
      boolean unlocked,
      String requiresFeature,
      Instant publishedAt) {

    static ContentResponse of(ContentService.VisibleItem visible) {
      ContentItem item = visible.item();
      return new ContentResponse(
          item.getId(),
          item.getType(),
          item.getTitle(),
          item.getSummary(),
          // The body is the paid part: withheld rather than returned and hidden by the client.
          visible.unlocked() ? item.getBody() : null,
          visible.unlocked() ? item.getUrl() : null,
          item.getLanguage(),
          item.getTopics(),
          item.getDurationMinutes(),
          visible.unlocked(),
          item.getRequiresFeature(),
          item.getPublishedAt());
    }
  }

  record CreateContentRequest(
      @NotNull ContentItem.Type type,
      @NotBlank @Size(max = 300) String title,
      @Size(max = 1000) String summary,
      @Size(max = 100000) String body,
      @Size(max = 2000) String url,
      @NotBlank @Size(max = 8) String language,
      @Size(max = 20) Set<@Size(max = 60) String> topics,
      @Min(1) @Max(100000) Integer durationMinutes,
      @Size(max = 40) String requiresFeature) {}

  record ProgressRequest(@Min(0) @Max(100) int percent) {}

  record ProgressResponse(UUID itemId, int percent, Instant lastViewedAt, Instant completedAt) {}

  private final ContentService content;

  ContentController(ContentService content) {
    this.content = content;
  }

  @GetMapping
  @Operation(summary = "Search the library", description = "Published items only.")
  List<ContentResponse> search(
      @RequestParam(required = false) @Size(max = 8) String language,
      @RequestParam(required = false) ContentItem.Type type,
      @RequestParam(required = false) @Size(max = 60) String topic,
      @RequestParam(required = false) @Size(max = 100) String q,
      @RequestParam(required = false) @Min(1) @Max(200) Integer limit) {

    return content.search(CurrentUser.require().id(), language, type, topic, q, limit).stream()
        .map(ContentResponse::of)
        .toList();
  }

  @GetMapping("/recommended")
  @PreAuthorize("hasRole('PATIENT')")
  @Operation(
      summary = "Suggested for me",
      description =
          "Rule-based: topics from my own concerns and goals. Phase 10 adds a semantic version; "
              + "this stays as the fallback.")
  List<ContentResponse> recommended(
      @RequestParam(required = false) @Size(max = 8) String language,
      @RequestParam(required = false) @Min(1) @Max(50) Integer limit) {

    return content.recommended(CurrentUser.require().id(), language, limit).stream()
        .map(ContentResponse::of)
        .toList();
  }

  @GetMapping("/{itemId}")
  @Operation(summary = "One item")
  ContentResponse read(@PathVariable UUID itemId) {
    return ContentResponse.of(content.read(CurrentUser.require().id(), itemId));
  }

  @PostMapping("/{itemId}/progress")
  @Operation(summary = "Record how far I got", description = "Progress only moves forward.")
  ProgressResponse recordProgress(
      @PathVariable UUID itemId, @Valid @RequestBody ProgressRequest request) {

    var progress = content.recordProgress(CurrentUser.require().id(), itemId, request.percent());
    return new ProgressResponse(
        progress.getItemId(),
        progress.getPercent(),
        progress.getLastViewedAt(),
        progress.getCompletedAt());
  }

  @GetMapping("/progress")
  @Operation(summary = "My progress across the library")
  List<ProgressResponse> progress() {
    return content.progressOf(CurrentUser.require().id()).stream()
        .map(
            p ->
                new ProgressResponse(
                    p.getItemId(), p.getPercent(), p.getLastViewedAt(), p.getCompletedAt()))
        .toList();
  }

  // --- authoring ---

  @PostMapping("/admin/items")
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("hasRole('ADMIN')")
  @Operation(summary = "Create an item", description = "Starts as a draft.")
  ContentResponse create(@Valid @RequestBody CreateContentRequest request) {
    ContentItem item =
        content.create(
            CurrentUser.require().id(),
            request.type(),
            request.title(),
            request.summary(),
            request.body(),
            request.url(),
            request.language(),
            request.topics(),
            request.durationMinutes(),
            request.requiresFeature());
    return ContentResponse.of(new ContentService.VisibleItem(item, true));
  }

  @PostMapping("/admin/items/{itemId}/publish")
  @PreAuthorize("hasRole('ADMIN')")
  @Operation(summary = "Publish an item")
  ContentResponse publish(@PathVariable UUID itemId) {
    return ContentResponse.of(new ContentService.VisibleItem(content.publish(itemId), true));
  }

  @PostMapping("/admin/items/{itemId}/archive")
  @PreAuthorize("hasRole('ADMIN')")
  @Operation(summary = "Archive an item")
  ContentResponse archive(@PathVariable UUID itemId) {
    return ContentResponse.of(new ContentService.VisibleItem(content.archive(itemId), true));
  }
}
