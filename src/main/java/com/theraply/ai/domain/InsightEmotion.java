package com.theraply.ai.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * One feeling the smart journal noticed, and how strongly (0–1).
 *
 * <p>A code from {@link InsightVocabulary} rather than free text: this is the column the weekly
 * dashboard groups by, and a controlled vocabulary is what makes that aggregation meaningful and
 * translatable.
 */
@Embeddable
public class InsightEmotion {

  @Column(name = "emotion", length = 40, nullable = false)
  private String emotion;

  @Column(name = "intensity", nullable = false, precision = 3, scale = 2)
  private BigDecimal intensity;

  protected InsightEmotion() {}

  public InsightEmotion(String emotion, double intensity) {
    if (!InsightVocabulary.EMOTIONS.contains(emotion)) {
      throw new IllegalArgumentException("emotion outside the vocabulary");
    }
    double clamped = Math.clamp(intensity, 0d, 1d);
    this.emotion = emotion;
    this.intensity = BigDecimal.valueOf(clamped).setScale(2, RoundingMode.HALF_UP);
  }

  public String getEmotion() {
    return emotion;
  }

  public double getIntensity() {
    return intensity.doubleValue();
  }

  @Override
  public boolean equals(Object other) {
    return other instanceof InsightEmotion that && emotion.equals(that.emotion);
  }

  @Override
  public int hashCode() {
    return emotion.hashCode();
  }

  @Override
  public String toString() {
    return "InsightEmotion[emotion=" + emotion + "]";
  }
}
