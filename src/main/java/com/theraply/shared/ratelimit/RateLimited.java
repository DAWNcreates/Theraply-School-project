package com.theraply.shared.ratelimit;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Applies a named rate-limit bucket to a controller method (N8). Limits are configured under {@code
 * theraply.rate-limit.buckets.<name>}; an unknown name means no limit, which a test forbids for the
 * endpoints that must have one.
 */
@Documented
@Retention(RetentionPolicy.RUNTIME)
@Target(ElementType.METHOD)
public @interface RateLimited {

  /** Bucket name, for example {@code auth} or {@code otp}. */
  String value();

  /** How callers are told apart. */
  Scope scope() default Scope.CLIENT_IP;

  enum Scope {
    /** One bucket per client IP: for endpoints reachable before authentication. */
    CLIENT_IP,
    /** One bucket per authenticated user. */
    USER
  }
}
