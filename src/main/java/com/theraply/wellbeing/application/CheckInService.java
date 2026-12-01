package com.theraply.wellbeing.application;

import com.theraply.care.SharingScope;
import com.theraply.identity.IdentityApi;
import com.theraply.identity.UserAccount;
import com.theraply.wellbeing.domain.CheckIn;
import com.theraply.wellbeing.infra.CheckInRepository;
import com.theraply.wellbeing.infra.ProgressSeriesStore;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Limit;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Check-ins and the progress series built from them (section 5.10).
 *
 * <p>A therapist reads these through the MOOD scope, which {@link SharingPolicy} checks and audits.
 * Series are bucketed in the patient's own zone, in SQL — see {@link ProgressSeriesStore} for why
 * that is not a detail.
 */
@Service
public class CheckInService {

  private final CheckInRepository checkIns;
  private final ProgressSeriesStore series;
  private final SharingPolicy sharing;
  private final IdentityApi identity;
  private final Clock clock;

  CheckInService(
      CheckInRepository checkIns,
      ProgressSeriesStore series,
      SharingPolicy sharing,
      IdentityApi identity,
      Clock clock) {
    this.checkIns = checkIns;
    this.series = series;
    this.sharing = sharing;
    this.identity = identity;
    this.clock = clock;
  }

  /** What a patient may record. Every metric is optional. */
  public record CheckInInput(
      Instant occurredAt,
      Integer mood,
      Integer anxiety,
      Integer stress,
      BigDecimal sleepHours,
      Integer energy,
      Integer socialActivity,
      Integer exerciseMinutes,
      String note) {}

  @Transactional
  public CheckIn record(UUID patientId, CheckInInput input) {
    Instant now = clock.instant();
    return checkIns.save(
        new CheckIn(
            patientId,
            input.occurredAt() == null ? now : input.occurredAt(),
            input.mood(),
            input.anxiety(),
            input.stress(),
            input.sleepHours(),
            input.energy(),
            input.socialActivity(),
            input.exerciseMinutes(),
            input.note(),
            now));
  }

  @Transactional
  public List<CheckIn> list(UUID callerId, UUID patientId) {
    sharing.requireAccess(callerId, patientId, SharingScope.MOOD, "CHECK_IN");
    return checkIns.findByPatientIdOrderByOccurredAtDesc(patientId);
  }

  /**
   * A bucketed series for one metric.
   *
   * @throws com.theraply.shared.error.ApiException 422 for an unknown metric
   */
  @Transactional
  public List<ProgressSeries.Point> series(
      UUID callerId,
      UUID patientId,
      String metric,
      ProgressSeries.Bucket bucket,
      Instant from,
      Instant to) {

    sharing.requireAccess(callerId, patientId, SharingScope.MOOD, "PROGRESS_SERIES");
    if (!ProgressSeriesStore.isKnownMetric(metric)) {
      throw new com.theraply.shared.error.BusinessRuleException(
          "unknown-metric", java.util.Map.of("metric", String.valueOf(metric)));
    }
    return series.series(patientId, metric, bucket, from, to, zoneOf(patientId));
  }

  /** The patient's most recent moods, for the workspace attention rules. */
  @Transactional(readOnly = true)
  public List<CheckIn> recentMoods(UUID patientId, int count) {
    return checkIns.findRecentWithMood(patientId, Limit.of(count));
  }

  @Transactional(readOnly = true)
  public List<CheckIn> inWindow(UUID patientId, Instant from, Instant to) {
    return checkIns.findInWindow(patientId, from, to);
  }

  /** Buckets are local to the patient, so a late-evening check-in lands on the right day. */
  private ZoneId zoneOf(UUID patientId) {
    return identity.findAccount(patientId).map(UserAccount::timeZone).orElse(ZoneOffset.UTC);
  }
}
