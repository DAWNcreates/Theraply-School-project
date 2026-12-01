package com.theraply.shared.privacy;

/** Wraps a value so that logging or string concatenation never reveals it. */
@Sensitive
public record Redacted<T>(T value) {

  @Override
  public String toString() {
    return "[REDACTED]";
  }
}
