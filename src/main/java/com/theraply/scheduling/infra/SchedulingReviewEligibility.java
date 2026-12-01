package com.theraply.scheduling.infra;

import com.theraply.scheduling.AppointmentStatus;
import com.theraply.therapists.ReviewEligibility;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Answers the therapists module's review-eligibility question from the appointment record.
 *
 * <p>Implementing a port the other module declares, rather than exposing another method on {@code
 * SchedulingApi}, is what keeps {@code therapists -> scheduling} from existing at all — see {@link
 * ReviewEligibility} for why that edge would close a cycle.
 */
@Service
class SchedulingReviewEligibility implements ReviewEligibility {

  private final AppointmentRepository appointments;

  SchedulingReviewEligibility(AppointmentRepository appointments) {
    this.appointments = appointments;
  }

  @Override
  @Transactional(readOnly = true)
  public boolean mayReview(UUID patientId, UUID therapistId) {
    return appointments.existsByPatientIdAndTherapistIdAndStatus(
        patientId, therapistId, AppointmentStatus.COMPLETED);
  }
}
