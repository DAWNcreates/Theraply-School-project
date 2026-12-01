package com.theraply.shared.ratelimit;

import com.theraply.shared.error.ApiException;
import java.util.Map;
import org.springframework.http.HttpStatus;

/** 429 with the number of seconds to wait. Carries no information about other callers. */
public class RateLimitExceededException extends ApiException {

  private static final long serialVersionUID = 1L;

  private final long retryAfterSeconds;

  public RateLimitExceededException(long retryAfterSeconds) {
    super(
        HttpStatus.TOO_MANY_REQUESTS,
        "rate-limit-exceeded",
        Map.of("retryAfterSeconds", retryAfterSeconds));
    this.retryAfterSeconds = retryAfterSeconds;
  }

  public long retryAfterSeconds() {
    return retryAfterSeconds;
  }
}
