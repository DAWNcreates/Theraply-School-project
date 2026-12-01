package com.theraply.shared.error;

import java.util.Map;
import org.springframework.http.HttpStatus;

/**
 * A well-formed request that violates a domain rule (422), for example booking inside the minimum
 * notice.
 */
public class BusinessRuleException extends ApiException {

  private static final long serialVersionUID = 1L;

  public BusinessRuleException(String code) {
    this(code, Map.of());
  }

  public BusinessRuleException(String code, Map<String, Object> properties) {
    super(HttpStatus.UNPROCESSABLE_CONTENT, code, properties);
  }
}
