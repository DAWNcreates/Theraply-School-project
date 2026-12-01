package com.theraply.shared.error;

import com.theraply.shared.logging.CorrelationIdFilter;
import java.net.URI;
import java.util.Locale;
import java.util.Map;
import org.springframework.context.MessageSource;
import org.springframework.context.NoSuchMessageException;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.stereotype.Component;

/**
 * Builds RFC 9457 Problem Details with a stable {@code code}, an i18n title/detail and the
 * correlation id. Titles and details come from {@code messages*.properties} ({@code
 * problem.<code>.title|detail}); the code is the machine-readable contract for clients.
 */
@Component
public class ProblemFactory {

  private static final String TYPE_PREFIX = "urn:theraply:problem:";

  private final MessageSource messages;

  public ProblemFactory(MessageSource messages) {
    this.messages = messages;
  }

  public ProblemDetail create(HttpStatusCode status, String code, Locale locale) {
    return create(status, code, Map.of(), locale);
  }

  public ProblemDetail create(
      HttpStatusCode status, String code, Map<String, Object> properties, Locale locale) {
    ProblemDetail problem = ProblemDetail.forStatus(status);
    problem.setType(URI.create(TYPE_PREFIX + code));
    problem.setTitle(message("problem." + code + ".title", locale, defaultTitle(status)));
    problem.setDetail(message("problem." + code + ".detail", locale, null));
    problem.setProperty("code", code);
    properties.forEach(problem::setProperty);
    enrich(problem);
    return problem;
  }

  /** Adds the correlation id; safe to call more than once. */
  public static ProblemDetail enrich(ProblemDetail problem) {
    String correlationId = CorrelationIdFilter.current();
    if (correlationId != null) {
      problem.setProperty("correlationId", correlationId);
    }
    return problem;
  }

  private String message(String key, Locale locale, String fallback) {
    try {
      return messages.getMessage(key, null, locale);
    } catch (NoSuchMessageException e) {
      return fallback;
    }
  }

  private static String defaultTitle(HttpStatusCode status) {
    return status instanceof HttpStatus http ? http.getReasonPhrase() : null;
  }
}
