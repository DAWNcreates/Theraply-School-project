package com.theraply.shared.error;

import jakarta.validation.ConstraintViolationException;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/**
 * Translates every failure into RFC 9457 Problem Details. Rules (N7): never echo rejected values,
 * exception messages or stack details to the client; log the exception type and correlation id
 * only.
 */
@RestControllerAdvice
public class GlobalExceptionHandler extends ResponseEntityExceptionHandler {

  private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

  private final ProblemFactory problems;

  public GlobalExceptionHandler(ProblemFactory problems) {
    this.problems = problems;
  }

  @ExceptionHandler(ApiException.class)
  ResponseEntity<ProblemDetail> handleApi(ApiException ex) {
    ProblemDetail problem = problems.create(ex.status(), ex.code(), ex.properties(), locale());
    return ResponseEntity.status(ex.status()).body(problem);
  }

  @ExceptionHandler(AccessDeniedException.class)
  ResponseEntity<ProblemDetail> handleAccessDenied(AccessDeniedException ex) {
    return respond(HttpStatus.FORBIDDEN, "forbidden");
  }

  @ExceptionHandler(AuthenticationException.class)
  ResponseEntity<ProblemDetail> handleAuthentication(AuthenticationException ex) {
    return respond(HttpStatus.UNAUTHORIZED, "unauthenticated");
  }

  @ExceptionHandler(ConstraintViolationException.class)
  ResponseEntity<ProblemDetail> handleConstraintViolation(ConstraintViolationException ex) {
    List<Map<String, String>> errors =
        ex.getConstraintViolations().stream()
            .map(v -> Map.of("field", v.getPropertyPath().toString(), "code", "invalid"))
            .toList();
    ProblemDetail problem =
        problems.create(HttpStatus.BAD_REQUEST, "validation", Map.of("errors", errors), locale());
    return ResponseEntity.badRequest().body(problem);
  }

  @ExceptionHandler({
    DataIntegrityViolationException.class,
    ObjectOptimisticLockingFailureException.class
  })
  ResponseEntity<ProblemDetail> handleConflict(Exception ex) {
    log.warn("Persistence conflict type={}", ex.getClass().getSimpleName());
    return respond(HttpStatus.CONFLICT, "conflict");
  }

  @ExceptionHandler(Exception.class)
  ResponseEntity<ProblemDetail> handleUnexpected(Exception ex) {
    // Stack trace is kept for diagnosis; exception messages must never carry sensitive data.
    log.error("Unhandled exception type={}", ex.getClass().getName(), ex);
    return respond(HttpStatus.INTERNAL_SERVER_ERROR, "internal");
  }

  @Override
  protected ResponseEntity<Object> handleMethodArgumentNotValid(
      MethodArgumentNotValidException ex,
      HttpHeaders headers,
      HttpStatusCode status,
      WebRequest request) {
    List<Map<String, String>> errors =
        ex.getBindingResult().getAllErrors().stream()
            .map(
                error ->
                    Map.of(
                        "field",
                        error instanceof FieldError fe ? fe.getField() : error.getObjectName(),
                        "code",
                        error.getCode() == null ? "invalid" : error.getCode()))
            .toList();
    ProblemDetail problem =
        problems.create(HttpStatus.BAD_REQUEST, "validation", Map.of("errors", errors), locale());
    return ResponseEntity.badRequest().headers(headers).body(problem);
  }

  @Override
  protected ResponseEntity<Object> handleHandlerMethodValidationException(
      HandlerMethodValidationException ex,
      HttpHeaders headers,
      HttpStatusCode status,
      WebRequest request) {
    ProblemDetail problem = problems.create(HttpStatus.BAD_REQUEST, "validation", locale());
    return ResponseEntity.badRequest().headers(headers).body(problem);
  }

  /** Framework-raised errors (404, 405, 415, malformed body...) get the same shape and i18n. */
  @Override
  protected ResponseEntity<Object> handleExceptionInternal(
      Exception ex,
      Object body,
      HttpHeaders headers,
      HttpStatusCode statusCode,
      WebRequest request) {
    String code = codeFor(statusCode);
    ProblemDetail problem = problems.create(statusCode, code, locale());
    return ResponseEntity.status(statusCode).headers(headers).body(problem);
  }

  private ResponseEntity<ProblemDetail> respond(HttpStatus status, String code) {
    return ResponseEntity.status(status).body(problems.create(status, code, locale()));
  }

  private static String codeFor(HttpStatusCode status) {
    return switch (status.value()) {
      case 400 -> "bad-request";
      case 401 -> "unauthenticated";
      case 403 -> "forbidden";
      case 404 -> "not-found";
      case 405 -> "method-not-allowed";
      case 409 -> "conflict";
      case 415 -> "unsupported-media-type";
      default -> status.is5xxServerError() ? "internal" : "bad-request";
    };
  }

  private static Locale locale() {
    return LocaleContextHolder.getLocale();
  }
}
