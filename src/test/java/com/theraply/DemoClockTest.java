package com.theraply;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.qameta.allure.TmsLink;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** The demo clock (BRIEF §7), written test-first: see tests/docs/reports/tdd.md. */
@TmsLink("TC-UNIT-NF-007")
@DisplayName("TC-UNIT-NF-007 Demo clock")
class DemoClockTest {

  private static final Instant BASE = Instant.parse("2026-10-18T09:00:00Z");

  private final DemoClock clock = new DemoClock(Clock.fixed(BASE, ZoneOffset.UTC));

  @Test
  @DisplayName("TC-UNIT-NF-007 without an advance it tells the real time")
  void followsTheBaseClock() {
    assertThat(clock.instant()).isEqualTo(BASE);
    assertThat(clock.offset()).isEqualTo(Duration.ZERO);
  }

  @Test
  @DisplayName("TC-UNIT-NF-007 advances accumulate")
  void advancesAccumulate() {
    clock.advance(Duration.ofHours(24));
    clock.advance(Duration.ofMinutes(30));

    assertThat(clock.offset()).isEqualTo(Duration.ofHours(24).plusMinutes(30));
    assertThat(clock.instant()).isEqualTo(BASE.plus(Duration.ofHours(24).plusMinutes(30)));
  }

  @Test
  @DisplayName("TC-UNIT-NF-007 time never goes backwards and never jumps more than a year")
  void rejectsNonPositiveAndHugeAdvances() {
    assertThatThrownBy(() -> clock.advance(Duration.ofMinutes(-1)))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> clock.advance(Duration.ZERO))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> clock.advance(Duration.ofDays(367)))
        .isInstanceOf(IllegalArgumentException.class);
    assertThat(clock.offset()).isEqualTo(Duration.ZERO);
  }

  @Test
  @DisplayName("TC-UNIT-NF-007 reset returns to the real time")
  void resetReturnsToRealTime() {
    clock.advance(Duration.ofDays(3));
    clock.reset();

    assertThat(clock.instant()).isEqualTo(BASE);
  }

  @Test
  @DisplayName("TC-UNIT-NF-007 a copy in another zone keeps the same advance")
  void zoneCopiesShareTheAdvance() {
    Clock paris = clock.withZone(ZoneId.of("Europe/Paris"));
    clock.advance(Duration.ofHours(2));

    assertThat(paris.getZone()).isEqualTo(ZoneId.of("Europe/Paris"));
    assertThat(paris.instant()).isEqualTo(BASE.plus(Duration.ofHours(2)));
  }
}
