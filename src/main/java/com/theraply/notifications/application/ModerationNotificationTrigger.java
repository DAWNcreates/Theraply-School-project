package com.theraply.notifications.application;

import com.theraply.admin.ModerationWarningIssued;
import com.theraply.notifications.NotificationType;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.modulith.events.ApplicationModuleListener;
import org.springframework.stereotype.Component;

/**
 * Tells a person a moderator warned them (section 5.16). The case id and nothing else: neither the
 * report nor what was reported travels in a notification.
 */
@Component
class ModerationNotificationTrigger {

  private final NotificationService notifications;

  ModerationNotificationTrigger(NotificationService notifications) {
    this.notifications = notifications;
  }

  @ApplicationModuleListener
  void onWarningIssued(ModerationWarningIssued event) {
    Map<String, String> payload = new LinkedHashMap<>();
    payload.put("caseId", event.caseId().toString());
    payload.put("deepLink", "/account/notices");
    notifications.notifyNow(event.userId(), NotificationType.MODERATION_NOTICE, payload);
  }
}
