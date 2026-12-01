package com.theraply.notifications.api;

import com.theraply.notifications.NotificationStatus;
import com.theraply.notifications.application.NotificationService;
import com.theraply.notifications.domain.Notification;
import com.theraply.shared.security.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The notification centre (section 5.13). Every endpoint serves the caller's own notifications and
 * nobody else's; the recipient comes from the token, so there is no id to tamper with.
 */
@RestController
@RequestMapping("/api/v1/notifications")
@PreAuthorize("isAuthenticated()")
@Validated
@Tag(name = "Notifications")
class NotificationController {

  @Schema(
      description =
          "A notification. The payload carries identifiers and a deep link only — never message, "
              + "journal or note text.")
  record NotificationResponse(
      UUID notificationId,
      String type,
      Map<String, String> payload,
      NotificationStatus status,
      Instant createdAt,
      Instant sentAt,
      Instant readAt) {}

  record UnreadCountResponse(long unread) {}

  record MarkAllReadResponse(int marked) {}

  private final NotificationService notifications;

  NotificationController(NotificationService notifications) {
    this.notifications = notifications;
  }

  @GetMapping
  @Operation(summary = "My notifications, newest first")
  List<NotificationResponse> mine(@RequestParam(defaultValue = "50") @Min(1) @Max(200) int limit) {
    return notifications.forUser(CurrentUser.require().id(), limit).stream()
        .map(this::toResponse)
        .toList();
  }

  @GetMapping("/unread-count")
  @Operation(summary = "How many I have not read")
  UnreadCountResponse unreadCount() {
    return new UnreadCountResponse(notifications.unreadCount(CurrentUser.require().id()));
  }

  @PostMapping("/{notificationId}/read")
  @Operation(summary = "Mark one as read")
  NotificationResponse markRead(@PathVariable UUID notificationId) {
    return toResponse(notifications.markRead(notificationId, CurrentUser.require().id()));
  }

  @PostMapping("/read-all")
  @Operation(summary = "Mark everything as read")
  MarkAllReadResponse markAllRead() {
    return new MarkAllReadResponse(notifications.markAllRead(CurrentUser.require().id()));
  }

  private NotificationResponse toResponse(Notification notification) {
    return new NotificationResponse(
        notification.getId(),
        notification.getType(),
        notifications.readPayload(notification),
        notification.getStatus(),
        notification.getCreatedAt(),
        notification.getSentAt(),
        notification.getReadAt());
  }
}
