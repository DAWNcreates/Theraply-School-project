package com.theraply.scheduling.api;

import com.theraply.scheduling.api.SchedulingDtos.CalendarFeedResponse;
import com.theraply.scheduling.application.CalendarService;
import com.theraply.shared.ratelimit.RateLimited;
import com.theraply.shared.security.CurrentUser;
import com.theraply.shared.security.PublicEndpoint;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Calendar subscription (section 5.6).
 *
 * <p>The feed itself is the one deliberately unauthenticated endpoint in the application: a
 * calendar client cannot present a bearer token, so the URL carries a long random secret instead.
 * That is why the feed contains no names and no clinical detail — the URL will be pasted into
 * third-party calendar software, and must stay harmless if it leaks. It is revocable for the same
 * reason.
 */
@RestController
@RequestMapping("/api/v1")
@Tag(name = "Calendar")
class CalendarController {

  private final CalendarService calendar;

  CalendarController(CalendarService calendar) {
    this.calendar = calendar;
  }

  @PostMapping("/me/calendar/feed")
  @PreAuthorize("isAuthenticated()")
  @Operation(
      summary = "Issue a calendar subscription URL",
      description = "Shown once and not recoverable. Issuing a new one revokes any previous URL.")
  CalendarFeedResponse issue() {
    String token = calendar.issueFeedToken(CurrentUser.require().id());
    return new CalendarFeedResponse("/api/v1/calendar/" + token + ".ics");
  }

  @DeleteMapping("/me/calendar/feed")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @PreAuthorize("isAuthenticated()")
  @Operation(summary = "Revoke my calendar subscription URLs")
  void revoke() {
    calendar.revokeFeedTokens(CurrentUser.require().id());
  }

  @GetMapping(value = "/calendar/{token}.ics", produces = "text/calendar")
  @PublicEndpoint("Calendar clients cannot authenticate; the URL's random token is the credential")
  @RateLimited("calendar-feed")
  @Operation(
      summary = "Calendar subscription feed",
      description =
          "Times and formats only, never names or clinical detail. An unknown or revoked token is "
              + "404, so a guess cannot be told apart from a revoked URL.")
  ResponseEntity<String> feed(@PathVariable @Size(min = 20, max = 64) String token) {
    return ResponseEntity.ok()
        .contentType(MediaType.parseMediaType("text/calendar;charset=UTF-8"))
        .header("Cache-Control", "no-store")
        .body(calendar.feed(token));
  }
}
