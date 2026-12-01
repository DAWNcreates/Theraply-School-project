package com.theraply.messaging.application;

import com.theraply.shared.error.ApiException;
import com.theraply.shared.error.BusinessRuleException;
import com.theraply.shared.error.ConflictException;
import java.util.Map;

/** Failures specific to messaging. */
public final class MessagingErrors {

  private MessagingErrors() {}

  /** The care relationship ended, so the thread is history rather than a place to write. */
  public static ApiException conversationClosed() {
    return new BusinessRuleException("conversation-closed");
  }

  /**
   * The same message id was already used with different content. Resending identical content is
   * idempotent and succeeds; changing the content under an id that is already taken is not.
   */
  public static ApiException messageIdReused() {
    return new ConflictException("message-id-reused", Map.of());
  }

  public static ApiException attachmentTooLarge(long maxBytes) {
    return new BusinessRuleException("attachment-too-large", Map.of("maxBytes", maxBytes));
  }

  public static ApiException attachmentTypeNotAllowed(String mimeType) {
    return new BusinessRuleException("attachment-type-not-allowed", Map.of("mimeType", mimeType));
  }

  /** Uploaded but not yet proven clean, or proven unsafe. Never served either way (N13). */
  public static ApiException attachmentNotAvailable(String scanStatus) {
    return new BusinessRuleException("attachment-not-available", Map.of("scanStatus", scanStatus));
  }

  public static ApiException searchQueryTooShort(int minLength) {
    return new BusinessRuleException("search-query-too-short", Map.of("minLength", minLength));
  }

  public static ApiException invalidCursor() {
    return new BusinessRuleException("invalid-cursor");
  }
}
