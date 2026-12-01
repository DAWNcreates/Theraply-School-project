package com.theraply.safety;

import java.util.List;
import java.util.UUID;

/**
 * The outcome of one assessment (section 6.4).
 *
 * @param blockAi true when an AI interaction must stop and the patient be shown resources instead;
 *     always false for human-to-human sources
 * @param resources crisis resources to show, empty when the level does not call for them
 * @param degraded true when the classifier failed; on AI paths that alone is enough to block
 */
public record RiskAssessment(
    UUID assessmentId,
    RiskLevel level,
    List<String> categories,
    boolean blockAi,
    boolean degraded,
    List<CrisisContact> resources,
    UUID incidentId) {

  /** A resource as shown to a patient. Placeholders say so in their own text. */
  public record CrisisContact(
      String name, String contact, String type, String hours, boolean verified) {}
}
