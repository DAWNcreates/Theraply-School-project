package com.theraply.messaging.api;

import com.theraply.messaging.api.MessagingDtos.ConversationResponse;
import com.theraply.messaging.api.MessagingDtos.MessagePageResponse;
import com.theraply.messaging.api.MessagingDtos.MessageResponse;
import com.theraply.messaging.api.MessagingDtos.ReadReceiptResponse;
import com.theraply.messaging.api.MessagingDtos.SearchResponse;
import com.theraply.messaging.api.MessagingDtos.SendMessageRequest;
import com.theraply.messaging.application.ConversationService;
import com.theraply.messaging.application.MessageService;
import com.theraply.messaging.domain.Message;
import com.theraply.shared.ratelimit.RateLimited;
import com.theraply.shared.security.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import java.util.List;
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
 * Conversations and messages (section 5.7).
 *
 * <p>Both participants use the same endpoints; every one of them resolves the conversation against
 * the caller first, and answers 404 rather than 403 when they are not a participant. Whether a
 * particular patient is seeing a particular therapist is not something an error code should
 * confirm.
 */
@RestController
@RequestMapping("/api/v1/conversations")
@PreAuthorize("hasAnyRole('PATIENT','THERAPIST')")
@Validated
@Tag(name = "Messaging")
class ConversationController {

  private final ConversationService conversations;
  private final MessageService messages;
  private final java.time.Clock clock;

  ConversationController(
      ConversationService conversations, MessageService messages, java.time.Clock clock) {
    this.conversations = conversations;
    this.messages = messages;
    this.clock = clock;
  }

  @GetMapping
  @Operation(summary = "My conversations, most recently active first")
  List<ConversationResponse> mine() {
    UUID userId = CurrentUser.require().id();
    return conversations.forUser(userId).stream()
        .map(
            conversation ->
                ConversationResponse.of(
                    conversation, conversations.unreadCount(conversation.getId(), userId)))
        .toList();
  }

  @GetMapping("/{conversationId}/messages")
  @Operation(
      summary = "History, newest first",
      description =
          "Cursor paging. The cursor is the last row's (sentAt, id), so a page boundary stays "
              + "stable even when two messages share a timestamp.")
  MessagePageResponse history(
      @PathVariable UUID conversationId,
      @RequestParam(required = false) @Size(max = 200) String cursor,
      @RequestParam(required = false) Integer size) {

    MessageService.Page page =
        messages.page(conversationId, CurrentUser.require().id(), cursor, size);
    return new MessagePageResponse(
        page.messages().stream().map(MessageResponse::of).toList(),
        page.nextCursor(),
        page.hasMore());
  }

  @PostMapping("/{conversationId}/messages")
  @ResponseStatus(HttpStatus.CREATED)
  @RateLimited(value = "messaging", scope = RateLimited.Scope.USER)
  @Operation(
      summary = "Send a message",
      description =
          "Idempotent on the client-generated message id. A closed conversation returns 422.")
  MessageResponse send(
      @PathVariable UUID conversationId, @Valid @RequestBody SendMessageRequest request) {

    Message sent =
        messages.send(
            conversationId,
            CurrentUser.require().id(),
            request.messageId(),
            request.type(),
            request.body(),
            request.attachmentId());
    return MessageResponse.of(sent);
  }

  @PostMapping("/{conversationId}/read")
  @Operation(summary = "Mark everything I received in this conversation as read")
  ReadReceiptResponse markRead(@PathVariable UUID conversationId) {
    UUID userId = CurrentUser.require().id();
    int marked = messages.markRead(conversationId, userId);
    // The injected clock, never Instant.now(): time is controllable in tests and in the demo.
    return new ReadReceiptResponse(conversationId, marked, clock.instant());
  }

  @GetMapping("/{conversationId}/search")
  @RateLimited(value = "messaging-search", scope = RateLimited.Scope.USER)
  @Operation(
      summary = "Search inside this conversation",
      description =
          "Full-text plus trigram, accent-insensitive. Scoped to this one conversation; there is "
              + "no cross-conversation search.")
  SearchResponse search(
      @PathVariable UUID conversationId, @RequestParam @Size(min = 1, max = 200) String q) {

    MessageService.SearchResult result =
        messages.search(conversationId, CurrentUser.require().id(), q);
    return new SearchResponse(
        result.messages().stream().map(MessageResponse::of).toList(),
        result.maxResults(),
        result.truncated());
  }
}
