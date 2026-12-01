package com.theraply.admin.api;

import com.theraply.admin.application.AnalyticsService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.LocalDate;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Platform analytics for administrators (section 5.16).
 *
 * <p>Counts only, from the nightly snapshot, with small cohorts withheld (N9). There is no filter
 * here that narrows a number towards an individual — no per-therapist breakdown, no date range
 * shorter than a day, no segmentation — because each of those turns an aggregate into a description
 * of someone.
 */
@RestController
@RequestMapping("/api/v1/admin/analytics")
@PreAuthorize("hasRole('ADMIN')")
@Validated
@Tag(name = "Analytics")
class AnalyticsController {

  @Schema(
      description =
          "A platform count. `value` is null and `suppressed` true when the number is below the "
              + "configured threshold — the number is withheld, not rounded.")
  record MetricResponse(String name, Integer value, boolean suppressed) {}

  record DayResponse(LocalDate date, List<MetricResponse> metrics, Double averageSessionMinutes) {}

  record RetentionResponse(
      LocalDate cohortWeek,
      int weeksSince,
      Integer cohortSize,
      Integer activeUsers,
      boolean suppressed) {}

  private final AnalyticsService analytics;

  AnalyticsController(AnalyticsService analytics) {
    this.analytics = analytics;
  }

  private static DayResponse toResponse(AnalyticsService.DayView day) {
    return new DayResponse(
        day.date(),
        day.metrics().stream()
            .map(m -> new MetricResponse(m.name(), m.value(), m.suppressed()))
            .toList(),
        day.averageSessionMinutes());
  }

  @GetMapping("/overview")
  @Operation(summary = "The most recent daily snapshot")
  DayResponse overview() {
    return toResponse(analytics.overview());
  }

  @GetMapping("/timeseries")
  @Operation(summary = "Daily snapshots over a range", description = "Oldest first.")
  List<DayResponse> timeSeries(
      @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
      @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
    return analytics.timeSeries(from, to).stream().map(AnalyticsController::toResponse).toList();
  }

  @GetMapping("/retention")
  @Operation(
      summary = "Weekly retention cohorts",
      description = "A cohort below the threshold is withheld whole, size and all.")
  List<RetentionResponse> retention() {
    return analytics.retention().stream()
        .map(
            cell ->
                new RetentionResponse(
                    cell.cohortWeek(),
                    cell.weeksSince(),
                    cell.cohortSize(),
                    cell.activeUsers(),
                    cell.suppressed()))
        .toList();
  }

  @PostMapping("/snapshot")
  @Operation(
      summary = "Recompute one day now",
      description = "The nightly job does this; this is for backfilling and for the demo.")
  DayResponse snapshot(
      @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
    return toResponse(analytics.computeFor(date));
  }
}
