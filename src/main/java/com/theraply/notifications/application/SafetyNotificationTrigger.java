package com.theraply.notifications.application;

import com.theraply.notifications.NotificationType;
import com.theraply.safety.SafetyEscalated;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.modulith.events.ApplicationModuleListener;
import org.springframework.stereotype.Component;

/**
 * Tells a patient's therapist about a safety escalation, when the policy says to (section 6.4).
 *
 * <p>Identifiers, a level and a deep link — never what the patient wrote. SAFETY_ESCALATION is the
 * one type that bypasses muting on the in-app channel, so a therapist cannot silence it by
 * accident. Who else is told, and how fast, is the escalation policy's to decide and is {@code
 * TODO(clinical-review)}.
 */
@Component
class SafetyNotificationTrigger {

  private final NotificationService notifications;

  SafetyNotificationTrigger(NotificationService notifications) {
    this.notifications = notifications;
  }

  @ApplicationModuleListener
  void onSafetyEscalated(SafetyEscalated event) {
    if (!event.notifyTherapist() || event.therapistId() == null) {
      return;
    }
    Map<String, String> payload = new LinkedHashMap<>();
    payload.put("patientId", event.patientId().toString());
    payload.put("level", event.level().name());
    payload.put("urgent", String.valueOf(event.urgent()));
    if (event.incidentId() != null) {
      payload.put("incidentId", event.incidentId().toString());
    }
    payload.put("deepLink", "/therapist/patients/" + event.patientId());

    notifications.notifyNow(event.therapistId(), NotificationType.SAFETY_ESCALATION, payload);
  }
}
