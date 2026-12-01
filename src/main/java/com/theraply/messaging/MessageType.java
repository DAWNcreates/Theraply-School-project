package com.theraply.messaging;

/** What kind of message was sent (section 5.7). */
public enum MessageType {
  /** Plain text. */
  TEXT,
  /** An audio attachment with a duration. */
  VOICE,
  /** Any other file. */
  ATTACHMENT;

  /** Whether this type carries a body rather than a file. */
  public boolean isText() {
    return this == TEXT;
  }
}
