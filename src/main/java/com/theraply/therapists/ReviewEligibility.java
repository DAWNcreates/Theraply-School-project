package com.theraply.therapists;

import java.util.UUID;

/**
 * Whether a patient has earned the right to review a therapist (section 5.3: at least one completed
 * session).
 *
 * <p>Declared here and implemented by the scheduling module — dependency inversion, on purpose.
 * Reviews are a therapists concern, but the fact they depend on lives in scheduling, and having
 * {@code therapists} call {@code SchedulingApi} directly closes a cycle: {@code care -> therapists
 * -> scheduling -> care}. The port keeps the arrows pointing one way, since scheduling already
 * depends on therapists for session types and prices.
 */
public interface ReviewEligibility {

  /** True when this patient has at least one completed appointment with this therapist. */
  boolean mayReview(UUID patientId, UUID therapistId);
}
