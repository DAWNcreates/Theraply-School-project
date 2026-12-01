package com.theraply.shared.error;

import java.util.Map;
import org.springframework.http.HttpStatus;

/** Authenticated caller lacks permission (403). */
public class ForbiddenException extends ApiException {

  private static final long serialVersionUID = 1L;

  public ForbiddenException() {
    super(HttpStatus.FORBIDDEN, "forbidden", Map.of());
  }
}
