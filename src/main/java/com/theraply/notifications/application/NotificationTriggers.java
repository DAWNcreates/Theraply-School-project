package com.theraply.notifications.application;

import com.theraply.care.CareRelationshipStarted;
import com.theraply.messaging.MessageSent;
import com.theraply.notifications.NotificationType;
import com.theraply.scheduling.AppointmentBooked;
import com.theraply.scheduling.AppointmentChanged;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.modulith.events.ApplicationModuleListener;
import org.springframework.stereotype.Component;

/**
 * Turns what happened elsewhere into notifications (section 5.13).
 *
 * <p>Every payload built here is identifiers, enum names, ISO timestamps and a deep link — never a
 * message body, a name or a reason. That is what lets a notification safely reach a lock screen or
 * an inbox: it says something happened and where to look, and the app authenticates the reader
 * before showing them anything (N7).
 */
@Component
class NotificationTriggers {

  private final NotificationService notifications;

  NotificationTriggers(NotificationService notifications) {
    this.notifications = notifications;
  }

  @ApplicationModuleListener
  void onCareRelationshipStarted(CareRelationshipStarted event) {
    // The therapist is the one who learns something: the patient just made the choice.
    notifications.notifyNow(
        event.therapistId(),
        NotificationType.CARE_RELATIONSHIP_STARTED,
        payload(
            "relationshipId",
            event.relationshipId().toString(),
            "deepLink",
            "/therapist/patients/" + event.patientId()));
  }

  @ApplicationModuleListener
  void onAppointmentBooked(AppointmentBooked event) {
    Map<String, String> payload =
        payload(
            "appointmentId", event.appointmentId().toString(),
            "startsAt", event.startsAt().toString(),
            "format", event.format().name(),
            "status", event.status().name(),
            "deepLink", "/appointments/" + event.appointmentId());

    notifications.notifyNow(event.therapistId(), NotificationType.APPOINTMENT_CHANGED, payload);
    notifications.notifyNow(event.patientId(), NotificationType.APPOINTMENT_CHANGED, payload);
  }

  @ApplicationModuleListener
  void onAppointmentChanged(AppointmentChanged event) {
    Map<String, String> payload =
        payload(
            "appointmentId", event.appointmentId().toString(),
            "from", event.from().name(),
            "to", event.to().name(),
            "startsAt", event.startsAt().toString(),
            "deepLink", "/appointments/" + event.appointmentId());

    // Whoever made the change already knows; the other party is the one who needs telling.
    if (!event.changedBy().equals(event.patientId())) {
      notifications.notifyNow(event.patientId(), NotificationType.APPOINTMENT_CHANGED, payload);
    }
    if (!event.changedBy().equals(event.therapistId())) {
      notifications.notifyNow(event.therapistId(), NotificationType.APPOINTMENT_CHANGED, payload);
    }
  }

  /**
   * A new message. The body is deliberately absent from the event itself and is not fetched here:
   * "you have a message" is all a notification may ever carry.
   */
  @ApplicationModuleListener
  void onMessageSent(MessageSent event) {
    notifications.notifyNow(
        event.recipientId(),
        NotificationType.NEW_MESSAGE,
        payload(
            "conversationId", event.conversationId().toString(),
            "messageId", event.messageId().toString(),
            "type", event.type().name(),
            "deepLink", "/conversations/" + event.conversationId()));
  }

  /** Ordered map so a payload reads predictably in the outbox and in tests. */
  private static Map<String, String> payload(String... keysAndValues) {
    Map<String, String> payload = new LinkedHashMap<>();
    for (int i = 0; i + 1 < keysAndValues.length; i += 2) {
      payload.put(keysAndValues[i], keysAndValues[i + 1]);
    }
    return payload;
  }
}
