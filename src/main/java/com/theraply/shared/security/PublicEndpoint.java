package com.theraply.shared.security;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Explicitly declares that a controller method is reachable without authentication (for example
 * login or crisis resources). Every controller method must carry either this annotation or an
 * authorization rule ({@code @PreAuthorize}); {@code EndpointRuleCoverageTest} fails otherwise
 * (N1). The URL must also be permitted in the security filter chain.
 */
@Documented
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.METHOD, ElementType.TYPE})
public @interface PublicEndpoint {

  /** Why this endpoint is public. */
  String value();
}
