package com.theraply.wellbeing.application;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/** The shapes the progress endpoints return (section 5.10). */
public final class ProgressSeries {

  private ProgressSeries() {}

  /**
   * How finely a series is bucketed. The SQL field name is fixed here rather than taken from a
   * request, because it is interpolated into a {@code date_trunc} call.
   */
  public enum Bucket {
    DAY("day"),
    WEEK("week"),
    MONTH("month");

    private final String sqlField;

    Bucket(String sqlField) {
      this.sqlField = sqlField;
    }

    public String sqlField() {
      return sqlField;
    }
  }

  /**
   * One bucket.
   *
   * @param bucketStart the local date the bucket begins, in the patient's zone
   * @param sampleCount how many check-ins contributed — a single-sample average is not a trend
   */
  public record Point(
      LocalDate bucketStart,
      BigDecimal min,
      BigDecimal average,
      BigDecimal max,
      long sampleCount) {}

  /**
   * Progress on one activity of a goal.
   *
   * @param targetCount what the patient aimed for, or null when they set no target
   */
  public record ActivityRollUp(
      UUID activityId, String title, Integer targetCount, long completedCount) {}
}
