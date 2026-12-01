package com.theraply.scheduling;

import static com.theraply.scheduling.AppointmentStatus.CANCELLED;
import static com.theraply.scheduling.AppointmentStatus.COMPLETED;
import static com.theraply.scheduling.AppointmentStatus.CONFIRMED;
import static com.theraply.scheduling.AppointmentStatus.NO_SHOW;
import static com.theraply.scheduling.AppointmentStatus.REQUESTED;
import static com.theraply.scheduling.AppointmentStatus.RESCHEDULED;
import static org.assertj.core.api.Assertions.assertThat;

import io.qameta.allure.TmsLink;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/** The appointment transition table against BRIEF §5.6, all 36 pairs (state-transition testing). */
@TmsLink("TC-UNIT-PAT-004")
@DisplayName("TC-UNIT-PAT-004 Appointment transition table")
class AppointmentStatusTransitionTest {

  private static final Map<AppointmentStatus, Set<AppointmentStatus>> EXPECTED =
      Map.of(
          REQUESTED, EnumSet.of(CONFIRMED, CANCELLED, RESCHEDULED),
          CONFIRMED, EnumSet.of(CANCELLED, RESCHEDULED, COMPLETED, NO_SHOW),
          CANCELLED, EnumSet.noneOf(AppointmentStatus.class),
          COMPLETED, EnumSet.noneOf(AppointmentStatus.class),
          NO_SHOW, EnumSet.noneOf(AppointmentStatus.class),
          RESCHEDULED, EnumSet.noneOf(AppointmentStatus.class));

  static Stream<Arguments> everyPair() {
    List<Arguments> pairs = new ArrayList<>();
    for (AppointmentStatus from : AppointmentStatus.values()) {
      for (AppointmentStatus to : AppointmentStatus.values()) {
        pairs.add(Arguments.of(from, to, EXPECTED.get(from).contains(to)));
      }
    }
    return pairs.stream();
  }

  @ParameterizedTest(name = "{0} → {1} allowed = {2}")
  @MethodSource("everyPair")
  @DisplayName("TC-UNIT-PAT-004 each pair matches the specification")
  void eachPairMatchesTheSpecification(
      AppointmentStatus from, AppointmentStatus to, boolean allowed) {
    assertThat(from.canTransitionTo(to)).isEqualTo(allowed);
  }

  @Test
  @DisplayName("TC-UNIT-PAT-004 the four final states have no way out")
  void finalStatesHaveNoWayOut() {
    for (AppointmentStatus terminal : List.of(CANCELLED, COMPLETED, NO_SHOW, RESCHEDULED)) {
      for (AppointmentStatus target : AppointmentStatus.values()) {
        assertThat(terminal.canTransitionTo(target)).as("%s → %s", terminal, target).isFalse();
      }
    }
  }
}
