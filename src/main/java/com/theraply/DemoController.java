package com.theraply;

import com.theraply.shared.config.NonProductionComponent;
import com.theraply.shared.outbox.DevOutbox;
import com.theraply.shared.security.PublicEndpoint;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Demo-only utilities (section 7): re-seed the database, and read the messages the fake senders
 * wrote instead of sending.
 *
 * <p>Unauthenticated, which is only acceptable because the whole bean exists solely when demo
 * seeding is switched on — a setting {@code ProductionSafetyGuard} refuses to start production
 * with. Nothing here touches real data, because in this configuration there is no real data.
 */
@RestController
@RequestMapping("/api/v1/demo")
@ConditionalOnProperty(name = "theraply.demo.seeding-enabled", havingValue = "true")
@Tag(name = "Demo")
class DemoController implements NonProductionComponent {

  record ResetResponse(String result) {}

  /** How far to move the clock: forward only, at most 366 days at a time. */
  record AdvanceRequest(@NotNull Duration advanceBy) {
    @AssertTrue(message = "must be positive and at most 366 days")
    boolean isForward() {
      // A missing value is @NotNull's to report; one message per problem.
      return advanceBy == null || DemoClock.isValidAdvance(advanceBy);
    }
  }

  record ClockResponse(Instant now, Duration offset) {}

  private final DemoDataSeeder seeder;
  private final DevOutbox outbox;
  private final DemoClock clock;

  DemoController(DemoDataSeeder seeder, DevOutbox outbox, DemoClock clock) {
    this.seeder = seeder;
    this.outbox = outbox;
    this.clock = clock;
  }

  @PostMapping("/reset")
  @PublicEndpoint("Demo profile only; the bean does not exist otherwise.")
  @Operation(
      summary = "Re-seed the demo database",
      description = "Removes every demo account and rebuilds the same synthetic platform.")
  ResetResponse reset() {
    return new ResetResponse(seeder.reset());
  }

  @PostMapping("/seed")
  @PublicEndpoint("Demo profile only; the bean does not exist otherwise.")
  @Operation(summary = "Seed if empty", description = "Idempotent: does nothing if already seeded.")
  ResetResponse seed() {
    return new ResetResponse(seeder.seed());
  }

  @GetMapping("/outbox")
  @PublicEndpoint("Demo profile only; the bean does not exist otherwise.")
  @Operation(
      summary = "What the fake senders would have sent",
      description = "Emails, SMS messages and one-time codes, newest first.")
  List<DevOutbox.Entry> outbox(
      @RequestParam(required = false) String destination,
      @RequestParam(defaultValue = "50") int limit) {
    return outbox.recent(destination, limit);
  }

  @GetMapping("/clock")
  @PublicEndpoint("Demo profile only; the bean does not exist otherwise.")
  @Operation(summary = "The demo clock", description = "Current application time and its advance.")
  ClockResponse clock() {
    return new ClockResponse(clock.instant(), clock.offset());
  }

  @PostMapping("/clock")
  @PublicEndpoint("Demo profile only; the bean does not exist otherwise.")
  @Operation(
      summary = "Move the demo clock forward",
      description =
          "Every service reads time from this clock, so reminders, no-shows and expiries can be "
              + "shown without waiting. ISO-8601 duration, forward only, at most 366 days.")
  ClockResponse advance(@Valid @RequestBody AdvanceRequest request) {
    clock.advance(request.advanceBy());
    return clock();
  }

  @DeleteMapping("/clock")
  @PublicEndpoint("Demo profile only; the bean does not exist otherwise.")
  @Operation(summary = "Reset the demo clock", description = "Back to real time.")
  ClockResponse resetClock() {
    clock.reset();
    return clock();
  }
}
