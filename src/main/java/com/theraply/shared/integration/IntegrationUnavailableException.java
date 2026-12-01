package com.theraply.shared.integration;

import com.theraply.shared.error.ApiException;
import java.util.Map;
import org.springframework.http.HttpStatus;

/**
 * A port has no working adapter: none is configured, or the provider is failing. 503 tells the
 * client the feature is temporarily unavailable without revealing which provider or why (N7).
 */
public class IntegrationUnavailableException extends ApiException {

  private static final long serialVersionUID = 1L;

  public IntegrationUnavailableException(String integration) {
    super(
        HttpStatus.SERVICE_UNAVAILABLE,
        "integration-unavailable",
        Map.of("integration", integration));
  }
}
