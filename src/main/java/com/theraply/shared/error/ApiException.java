package com.theraply.shared.error;

import java.util.Map;
import org.springframework.http.HttpStatus;

/**
 * Base class for expected, client-visible failures. The {@code code} selects the i18n title and
 * detail ({@code problem.<code>.*}) and is exposed as the {@code code} property of the Problem
 * Details response. Messages and properties must never contain sensitive content (N7).
 */
public abstract class ApiException extends RuntimeException {

  private static final long serialVersionUID = 1L;

  private final HttpStatus status;
  private final String code;
  private final transient Map<String, Object> properties;

  protected ApiException(HttpStatus status, String code, Map<String, Object> properties) {
    super(code);
    this.status = status;
    this.code = code;
    this.properties = properties == null ? Map.of() : Map.copyOf(properties);
  }

  public HttpStatus status() {
    return status;
  }

  public String code() {
    return code;
  }

  public Map<String, Object> properties() {
    return properties;
  }
}
