package com.theraply.audit.infra;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.audit.Audited;
import java.util.UUID;
import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;
import org.aspectj.lang.reflect.MethodSignature;
import org.springframework.expression.EvaluationContext;
import org.springframework.expression.ExpressionParser;
import org.springframework.expression.spel.standard.SpelExpressionParser;
import org.springframework.expression.spel.support.SimpleEvaluationContext;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;

/** Writes an audit event around every {@link Audited} method, including denied and failed calls. */
@Aspect
@Component
class AuditedAspect {

  private final AuditService audit;
  private final ExpressionParser parser = new SpelExpressionParser();

  AuditedAspect(AuditService audit) {
    this.audit = audit;
  }

  @Around("@annotation(audited)")
  Object around(ProceedingJoinPoint joinPoint, Audited audited) throws Throwable {
    EvaluationContext context = context(joinPoint);
    String resourceId = evaluate(audited.resourceId(), context);
    UUID subject = toUuid(evaluate(audited.subjectPatientId(), context));
    try {
      Object result = joinPoint.proceed();
      record(audited, resourceId, subject, AuditOutcome.SUCCESS);
      return result;
    } catch (AccessDeniedException e) {
      record(audited, resourceId, subject, AuditOutcome.DENIED);
      throw e;
    } catch (Throwable e) {
      record(audited, resourceId, subject, AuditOutcome.FAILURE);
      throw e;
    }
  }

  private void record(Audited audited, String resourceId, UUID subject, AuditOutcome outcome) {
    audit.record(
        new AuditEntry(audited.action(), audited.resourceType(), resourceId, subject, outcome));
  }

  private EvaluationContext context(ProceedingJoinPoint joinPoint) {
    MethodSignature signature = (MethodSignature) joinPoint.getSignature();
    SimpleEvaluationContext context = SimpleEvaluationContext.forReadOnlyDataBinding().build();
    String[] names = signature.getParameterNames();
    Object[] args = joinPoint.getArgs();
    if (names != null) {
      for (int i = 0; i < names.length; i++) {
        context.setVariable(names[i], args[i]);
      }
    }
    return context;
  }

  private String evaluate(String expression, EvaluationContext context) {
    if (expression == null || expression.isBlank()) {
      return null;
    }
    Object value = parser.parseExpression(expression).getValue(context);
    return value == null ? null : value.toString();
  }

  private static UUID toUuid(String value) {
    return value == null ? null : UUID.fromString(value);
  }
}
