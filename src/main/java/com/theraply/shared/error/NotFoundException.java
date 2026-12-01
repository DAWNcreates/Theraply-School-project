package com.theraply.shared.error;

import java.util.Map;
import org.springframework.http.HttpStatus;

/**
 * Resource missing <em>or not visible to the caller</em>. Use this instead of 403 when revealing
 * existence would leak information (IDOR protection).
 */
public class NotFoundException extends ApiException {

  private static final long serialVersionUID = 1L;

  public NotFoundException() {
    super(HttpStatus.NOT_FOUND, "not-found", Map.of());
  }
}
