package com.theraply.workspace;

import static org.assertj.core.api.Assertions.assertThat;

import com.theraply.workspace.application.AttentionRules;
import java.time.Duration;
import org.junit.jupiter.api.Test;

/**
 * Section 5.11: attention is rule-based, configurable, and never inferred.
 *
 * <p>The thresholds themselves are a clinical question, not an engineering one, so what is pinned
 * here is that they are configurable and that the defaults are sane — not that any particular
 * number is correct.
 */
class AttentionRulesTest {

  @Test
  void theConfiguredDefaultsAreUsableAsTheyStand() {
    AttentionRules rules = new AttentionRules(null, null, 0, 0);

    assertThat(rules.noCheckInFor()).isEqualTo(Duration.ofDays(7));
    assertThat(rules.noContactFor()).isEqualTo(Duration.ofDays(14));
    assertThat(rules.moodDeclineSamples()).isEqualTo(4);
    assertThat(rules.moodDeclineDrop()).isEqualTo(3);
  }

  @Test
  void everyThresholdCanBeOverridden() {
    AttentionRules rules = new AttentionRules(Duration.ofDays(3), Duration.ofDays(30), 6, 2);

    assertThat(rules.noCheckInFor()).isEqualTo(Duration.ofDays(3));
    assertThat(rules.noContactFor()).isEqualTo(Duration.ofDays(30));
    assertThat(rules.moodDeclineSamples()).isEqualTo(6);
    assertThat(rules.moodDeclineDrop()).isEqualTo(2);
  }

  /**
   * One sample cannot show a trend, so a configuration asking for it falls back rather than
   * flagging every patient after a single low mood.
   */
  @Test
  void aSingleSampleCannotConstituteADecline() {
    assertThat(new AttentionRules(null, null, 1, 3).moodDeclineSamples()).isEqualTo(4);
  }

  /** Every reason a flag can carry is a code the client can translate, not a sentence. */
  @Test
  void everyAttentionReasonIsAStableCode() {
    for (AttentionReason reason : AttentionReason.values()) {
      assertThat(reason.name()).matches("[A-Z_]+");
    }
    assertThat(AttentionReason.values()).contains(AttentionReason.OPEN_SAFETY_FLAG);
  }
}
