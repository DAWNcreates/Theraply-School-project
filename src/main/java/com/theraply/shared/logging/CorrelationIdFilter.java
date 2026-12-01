package com.theraply.shared.logging;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.UUID;
import java.util.regex.Pattern;
import org.slf4j.MDC;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Assigns a correlation id to every request (accepting a well-formed inbound {@code
 * X-Correlation-Id}), exposes it through the MDC for structured logs and echoes it in the response.
 * Runs before Spring Security so that authentication failures carry the id too.
 *
 * <p>Registered through {@link CorrelationIdConfig} and deliberately not a bean itself: Modulith's
 * observability proxies module beans, and a proxied filter breaks {@code GenericFilterBean.init}.
 */
public class CorrelationIdFilter extends OncePerRequestFilter {

  public static final String HEADER = "X-Correlation-Id";
  public static final String MDC_KEY = "correlationId";
  private static final Pattern VALID = Pattern.compile("[A-Za-z0-9._-]{8,64}");

  /** Returns the correlation id of the current request, or {@code null} outside a request. */
  public static String current() {
    return MDC.get(MDC_KEY);
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    String inbound = request.getHeader(HEADER);
    String id = inbound != null && VALID.matcher(inbound).matches() ? inbound : newId();
    MDC.put(MDC_KEY, id);
    response.setHeader(HEADER, id);
    try {
      chain.doFilter(request, response);
    } finally {
      MDC.remove(MDC_KEY);
    }
  }

  private static String newId() {
    return UUID.randomUUID().toString();
  }
}
