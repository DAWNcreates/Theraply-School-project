package com.theraply.notifications;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.catchThrowable;

import com.theraply.notifications.application.NotificationService;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * N7, section 5.13: "payloads never carry sensitive content (IDs and deep links only — no message
 * or journal text)".
 *
 * <p>A notification is the least controlled thing this system produces. It reaches a lock screen, a
 * mail provider, an SMS gateway and whoever happens to be looking at the phone. The guard is
 * therefore in the code that creates every notification rather than in a convention, and this test
 * pins its behaviour.
 */
class NotificationPayloadTest {

  /** The guard is package-private on purpose; it is an invariant, not an API. */
  private static void assertNoFreeText(Map<String, String> payload) throws Exception {
    Method method = NotificationService.class.getDeclaredMethod("assertNoFreeText", Map.class);
    method.setAccessible(true);
    try {
      method.invoke(null, payload);
    } catch (InvocationTargetException e) {
      if (e.getCause() instanceof RuntimeException cause) {
        throw cause;
      }
      throw e;
    }
  }

  private static Map<String, String> payload(String... keysAndValues) {
    Map<String, String> payload = new LinkedHashMap<>();
    for (int i = 0; i + 1 < keysAndValues.length; i += 2) {
      payload.put(keysAndValues[i], keysAndValues[i + 1]);
    }
    return payload;
  }

  @Test
  void identifiersTimestampsAndDeepLinksAreAccepted() {
    assertThat(
            catchThrowable(
                () ->
                    assertNoFreeText(
                        payload(
                            "appointmentId", "8e3f0635-4b49-452a-8b16-64f4bce5884b",
                            "startsAt", "2026-06-10T13:00:00Z",
                            "format", "VIDEO",
                            "deepLink", "/appointments/8e3f0635-4b49-452a-8b16-64f4bce5884b"))))
        .isNull();
  }

  @Test
  void aMessageBodyIsRefused() {
    String body =
        "I have been feeling much worse since we last spoke and I did not want to say it out loud "
            + "in the session, but I have been struggling to get out of bed most mornings and I "
            + "think I need to talk about changing my medication before things get any worse.";

    assertThatThrownBy(() -> assertNoFreeText(payload("preview", body)))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("free text");
  }

  @Test
  void anythingWithANewlineIsRefusedHoweverShort() {
    assertThatThrownBy(() -> assertNoFreeText(payload("note", "Line one\nLine two")))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void aNullValueIsTolerated() {
    Map<String, String> payload = new LinkedHashMap<>();
    payload.put("cancelReason", null);

    assertThat(catchThrowable(() -> assertNoFreeText(payload))).isNull();
  }

  /** Every notification type must be able to say what it is without saying what was said. */
  @Test
  void everyTypeHasAtLeastOneDefaultChannelAndOnlySafetyBypassesMuting() {
    for (NotificationType type : NotificationType.values()) {
      assertThat(type.defaultChannels()).as("%s has no channels", type).isNotEmpty();
      assertThat(type.code()).isNotBlank();
      if (type.bypassesMuting()) {
        assertThat(type).isEqualTo(NotificationType.SAFETY_ESCALATION);
      }
    }
  }
}
