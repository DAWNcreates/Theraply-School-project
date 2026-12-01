package com.theraply.safety;

/**
 * The safety agent's single entry point (section 6.4). In-process only: there is no public endpoint
 * that assesses arbitrary text.
 *
 * <p>The system never diagnoses and never presents itself as a therapist. An assessment decides
 * what the platform should do next — show resources, open an incident, stop an AI answer — and
 * nothing more.
 */
public interface SafetyService {

  /**
   * Assesses text and applies the escalation policy.
   *
   * <p>Fails closed on AI paths: if the classifier is unavailable, the result blocks the AI
   * interaction, carries resources, and a SAFETY_DEGRADED incident is recorded. On human paths a
   * failure never blocks anything.
   */
  RiskAssessment assess(SafetyInput input);
}
