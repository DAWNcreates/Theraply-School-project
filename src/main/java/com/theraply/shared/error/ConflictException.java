package com.theraply.shared.error;

import java.util.Map;
import org.springframework.http.HttpStatus;

/**
 * State conflict (409): double booking, stale version, duplicate idempotency key with different
 * payload.
 */
public class ConflictException extends ApiException {

  private static final long serialVersionUID = 1L;

  public ConflictException() {
    this("conflict", Map.of());
  }

  public ConflictException(String code, Map<String, Object> properties) {
    super(HttpStatus.CONFLICT, code, properties);
  }
}
