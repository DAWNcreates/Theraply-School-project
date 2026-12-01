package com.theraply.safety.application;

import com.theraply.safety.RiskLevel;
import java.util.EnumMap;
import java.util.Map;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * The escalation policy and resource-serving rules (section 6.4).
 *
 * <p>The defaults below are the actions the brief lists per level, not a clinical design: which
 * levels notify a therapist, open an incident or stop an AI answer must be decided with qualified
 * professionals before any real use. {@code TODO(clinical-review)} — {@code docs/OPEN_QUESTIONS.md}
 * #10.
 *
 * @param escalation what to do at each level; a level with no entry does nothing beyond recording
 * @param serveUnverifiedResources whether crisis resources nobody has verified may be shown. True
 *     in demo so the placeholders are visible; production must set it false and {@code
 *     SafetyProductionCheck} refuses to start otherwise
 * @param defaultCountry used when a caller's country is unknown
 * @param notifyTherapistForJournal whether an escalation raised by a journal entry tells the
 *     therapist. Off by default: journals are private unless shared (N3), and telling a therapist
 *     that an unshared entry was flagged would disclose it. The incident still reaches the review
 *     queue. A clinical and privacy decision — {@code docs/OPEN_QUESTIONS.md} #21.
 */
@ConfigurationProperties("theraply.safety")
public record SafetyProperties(
    Map<RiskLevel, Action> escalation,
    boolean serveUnverifiedResources,
    String defaultCountry,
    boolean notifyTherapistForJournal) {

  /**
   * @param showResources include crisis resources in the response
   * @param notifyTherapist tell the patient's therapist, identifiers only
   * @param openIncident put it in the review queue
   * @param blockAi stop an AI interaction (never human contact)
   * @param urgent mark the incident urgent
   */
  public record Action(
      boolean showResources,
      boolean notifyTherapist,
      boolean openIncident,
      boolean blockAi,
      boolean urgent) {

    static final Action NOTHING = new Action(false, false, false, false, false);
  }

  public SafetyProperties {
    Map<RiskLevel, Action> policy = new EnumMap<>(RiskLevel.class);
    if (escalation == null || escalation.isEmpty()) {
      // The brief's own table (section 6.4), used when configuration says nothing.
      policy.put(RiskLevel.ELEVATED, new Action(true, true, false, false, false));
      policy.put(RiskLevel.HIGH, new Action(true, true, true, true, false));
      policy.put(RiskLevel.IMMINENT, new Action(true, true, true, true, true));
    } else {
      policy.putAll(escalation);
    }
    escalation = policy;
    defaultCountry = defaultCountry == null || defaultCountry.isBlank() ? "FR" : defaultCountry;
  }

  public Action actionFor(RiskLevel level) {
    return escalation.getOrDefault(level, Action.NOTHING);
  }
}
