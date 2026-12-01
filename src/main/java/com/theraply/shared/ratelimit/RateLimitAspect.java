package com.theraply.shared.ratelimit;

import com.theraply.shared.security.CurrentUser;
import jakarta.servlet.http.HttpServletRequest;
import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/** Applies {@link RateLimited} to controller methods. */
@Aspect
@Component
class RateLimitAspect {

  private final RateLimiter limiter;

  RateLimitAspect(RateLimiter limiter) {
    this.limiter = limiter;
  }

  @Around("@annotation(rateLimited)")
  Object around(ProceedingJoinPoint joinPoint, RateLimited rateLimited) throws Throwable {
    limiter.check(rateLimited.value(), key(rateLimited.scope()));
    return joinPoint.proceed();
  }

  private static String key(RateLimited.Scope scope) {
    if (scope == RateLimited.Scope.USER) {
      return CurrentUser.get()
          .map(user -> user.id().toString())
          .orElseGet(RateLimitAspect::clientIp);
    }
    return clientIp();
  }

  /**
   * The direct peer address. Proxy headers are deliberately ignored: they are attacker-controlled
   * unless a trusted proxy is configured (TODO(phase-11): honour Forwarded once deployment is
   * known).
   */
  private static String clientIp() {
    if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs) {
      HttpServletRequest request = attrs.getRequest();
      String address = request.getRemoteAddr();
      return address == null ? "unknown" : address;
    }
    return "unknown";
  }
}
