package com.theraply.shared.privacy;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Marks a type that carries sensitive content (journal text, notes, message bodies, health data).
 * Such a type must declare its own {@code toString()} that never prints that content; a test fails
 * the build otherwise (N7).
 */
@Documented
@Retention(RetentionPolicy.RUNTIME)
@Target(ElementType.TYPE)
public @interface Sensitive {}
