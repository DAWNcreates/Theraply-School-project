package com.theraply.ai;

/**
 * The model could not be reached, refused the call, timed out, or answered something unusable.
 *
 * <p>Deliberately one exception for all of those: from the caller's point of view there is no
 * answer, and every AI path treats "no answer" the same way — it says so rather than guessing, and
 * the safety pipeline stays closed (N13).
 */
public class LlmUnavailableException extends RuntimeException {

  private static final long serialVersionUID = 1L;

  public LlmUnavailableException(String message) {
    super(message);
  }

  public LlmUnavailableException(String message, Throwable cause) {
    super(message, cause);
  }
}
