package com.theraply.scheduling.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.theraply.audit.AuditService;
import com.theraply.billing.EntitlementService;
import com.theraply.care.CareApi;
import com.theraply.care.RelationshipStatus;
import com.theraply.identity.IdentityApi;
import com.theraply.scheduling.domain.Appointment;
import com.theraply.scheduling.domain.BookingPolicy;
import com.theraply.scheduling.infra.AppointmentRepository;
import com.theraply.shared.error.ApiException;
import com.theraply.shared.money.Money;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import com.theraply.therapists.TherapistsApi;
import io.qameta.allure.TmsLink;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Currency;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;

/**
 * Boundary values of the default booking policy (12 h notice, 24 h patient cancellation window, 3
 * reschedules), with every collaborator isolated by Mockito.
 *
 * <p>Just past each boundary the service moves on to its next check; the test makes that next check
 * fail on purpose, so the error code tells which side of the boundary the request fell on.
 */
@TmsLink("TC-UNIT-PAT-005")
@DisplayName("TC-UNIT-PAT-005 Booking policy boundaries")
class BookingPolicyBoundariesTest {

  private static final Instant NOW = Instant.parse("2026-11-02T10:00:00Z");
  private static final UUID PATIENT = UUID.randomUUID();
  private static final UUID THERAPIST = UUID.randomUUID();

  private final AppointmentRepository appointments = mock(AppointmentRepository.class);
  private final AvailabilityService availability = mock(AvailabilityService.class);
  private final CareApi care = mock(CareApi.class);
  private BookingService service;

  @BeforeEach
  void setUp() {
    service =
        new BookingService(
            appointments,
            availability,
            care,
            mock(TherapistsApi.class),
            mock(IdentityApi.class),
            mock(AuditService.class),
            mock(EntitlementService.class),
            mock(ApplicationEventPublisher.class),
            Clock.fixed(NOW, ZoneOffset.UTC));
    when(availability.properties()).thenReturn(new SchedulingProperties(null, null, 0, null, 0));
    when(availability.policyOf(THERAPIST)).thenReturn(new BookingPolicy(THERAPIST, NOW));
    when(care.activeRelationshipOf(PATIENT))
        .thenReturn(
            Optional.of(
                new CareApi.Relationship(
                    UUID.randomUUID(),
                    PATIENT,
                    THERAPIST,
                    RelationshipStatus.ACTIVE,
                    Set.of(),
                    NOW,
                    null)));
    // The check after each boundary always fails, so nothing is ever written.
    when(availability.isWithinPattern(any(), any(), any())).thenReturn(false);
    when(availability.isOffered(any(), any(), any())).thenReturn(false);
  }

  private String codeOf(Runnable action) {
    ApiException error = catchThrowableOfType(ApiException.class, action::run);
    assertThat(error).as("a business error is expected").isNotNull();
    return error.code();
  }

  private Appointment appointmentStartingIn(Duration delay, int previousReschedules) {
    Instant start = NOW.plus(delay);
    Appointment appointment =
        new Appointment(
            PATIENT,
            THERAPIST,
            start,
            start.plus(Duration.ofMinutes(50)),
            ZoneId.of("Europe/Paris"),
            SessionFormat.VIDEO,
            new Money(6000, Currency.getInstance("EUR")),
            true,
            null,
            NOW.minus(Duration.ofDays(7)));
    if (previousReschedules > 0) {
      appointment.inheritRescheduleCount(previousReschedules - 1);
    }
    when(appointments.findById(appointment.getId())).thenReturn(Optional.of(appointment));
    return appointment;
  }

  @Test
  @DisplayName("TC-UNIT-PAT-005 booking 11 h 59 ahead is too late, 12 h 00 passes the notice check")
  void minimumNotice() {
    Instant tooLate = NOW.plus(Duration.ofHours(12)).minusSeconds(60);
    Instant justInTime = NOW.plus(Duration.ofHours(12));

    assertThat(codeOf(() -> service.book(PATIENT, THERAPIST, tooLate, SessionFormat.VIDEO)))
        .isEqualTo("booking-too-late");
    assertThat(codeOf(() -> service.book(PATIENT, THERAPIST, justInTime, SessionFormat.VIDEO)))
        .isEqualTo("slot-not-offered");
  }

  @Test
  @DisplayName("TC-UNIT-PAT-005 the patient may cancel at 24 h 00 but not at 23 h 59")
  void patientCancellationWindow() {
    Appointment tooLate = appointmentStartingIn(Duration.ofHours(24).minusSeconds(60), 0);
    assertThat(codeOf(() -> service.cancel(tooLate.getId(), PATIENT, null)))
        .isEqualTo("cancellation-window-passed");

    Appointment inTime = appointmentStartingIn(Duration.ofHours(24), 0);
    Appointment cancelled = service.cancel(inTime.getId(), PATIENT, null);
    assertThat(cancelled.getStatus())
        .isEqualTo(com.theraply.scheduling.AppointmentStatus.CANCELLED);
  }

  @Test
  @DisplayName("TC-UNIT-PAT-005 the therapist may cancel even one hour before")
  void therapistMayAlwaysCancel() {
    Appointment soon = appointmentStartingIn(Duration.ofHours(1), 0);
    Appointment cancelled = service.cancel(soon.getId(), THERAPIST, null);
    assertThat(cancelled.getStatus())
        .isEqualTo(com.theraply.scheduling.AppointmentStatus.CANCELLED);
  }

  @Test
  @DisplayName("TC-UNIT-PAT-005 a third reschedule is allowed, a fourth is refused")
  void rescheduleLimit() {
    Instant newStart = NOW.plus(Duration.ofDays(5));

    Appointment twice = appointmentStartingIn(Duration.ofDays(3), 2);
    assertThat(codeOf(() -> service.reschedule(twice.getId(), PATIENT, newStart)))
        .isEqualTo("slot-not-offered");

    Appointment thrice = appointmentStartingIn(Duration.ofDays(3), 3);
    assertThat(codeOf(() -> service.reschedule(thrice.getId(), PATIENT, newStart)))
        .isEqualTo("reschedule-limit-reached");
  }
}
