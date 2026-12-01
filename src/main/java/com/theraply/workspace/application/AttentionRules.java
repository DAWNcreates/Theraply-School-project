package com.theraply.workspace.application;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * When a patient should be flagged as needing attention (section 5.11).
 *
 * <p>Every rule is a threshold in configuration, and every flag states which rule produced it.
 * Nothing here infers anything: the brief is explicit that attention is rule-based and never
 * AI-inferred, because a therapist acting on a flag needs to know exactly what it means.
 *
 * <p>The thresholds themselves are placeholders. What counts as a worrying decline is a clinical
 * judgment, not an engineering one — {@code TODO(clinical-review)}, {@code docs/OPEN_QUESTIONS.md}
 * #13.
 *
 * @param noCheckInFor a patient who has stopped checking in
 * @param noContactFor no message and no session
 * @param moodDeclineSamples how many recent check-ins the decline rule looks at
 * @param moodDeclineDrop the drop, on the 1–10 scale, that counts as a sustained decline
 */
@ConfigurationProperties("theraply.workspace.attention")
public record AttentionRules(
    Duration noCheckInFor, Duration noContactFor, int moodDeclineSamples, int moodDeclineDrop) {

  public AttentionRules {
    noCheckInFor = noCheckInFor == null ? Duration.ofDays(7) : noCheckInFor;
    noContactFor = noContactFor == null ? Duration.ofDays(14) : noContactFor;
    moodDeclineSamples = moodDeclineSamples <= 1 ? 4 : moodDeclineSamples;
    moodDeclineDrop = moodDeclineDrop <= 0 ? 3 : moodDeclineDrop;
  }
}
