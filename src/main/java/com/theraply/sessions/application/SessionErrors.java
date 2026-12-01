package com.theraply.sessions.application;

import com.theraply.shared.error.ApiException;
import com.theraply.shared.error.BusinessRuleException;
import java.util.Map;

/** Failures specific to live sessions. */
public final class SessionErrors {

  private SessionErrors() {}

  /** Too early, or long past the end. */
  public static ApiException outsideJoinWindow(long joinWindowMinutes) {
    return new BusinessRuleException(
        "outside-join-window", Map.of("joinWindowMinutes", joinWindowMinutes));
  }

  /** Already finished, missed or cancelled. */
  public static ApiException sessionNotJoinable(String status) {
    return new BusinessRuleException("session-not-joinable", Map.of("status", status));
  }

  /** A summary or wrap-up before the session actually happened. */
  public static ApiException sessionNotComplete(String status) {
    return new BusinessRuleException("session-not-complete", Map.of("status", status));
  }

  public static ApiException invalidSessionTransition(String status) {
    return new BusinessRuleException("invalid-session-transition", Map.of("status", status));
  }
}
