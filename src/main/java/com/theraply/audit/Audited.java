package com.theraply.audit;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Records an audit event around a sensitive read or action. Expressions are SpEL evaluated against
 * the method arguments by parameter name (for example {@code "#patientId"}) and are written by
 * developers, never taken from user input.
 *
 * <p>Outcome: {@code SUCCESS} when the method returns, {@code DENIED} on access denial, {@code
 * FAILURE} on any other exception (which is rethrown).
 */
@Documented
@Retention(RetentionPolicy.RUNTIME)
@Target(ElementType.METHOD)
public @interface Audited {

  String action();

  String resourceType();

  /** SpEL for the resource id; empty when there is none. */
  String resourceId() default "";

  /** SpEL for the subject patient id; empty when no patient data is involved. */
  String subjectPatientId() default "";
}
