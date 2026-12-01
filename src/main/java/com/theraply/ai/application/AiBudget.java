package com.theraply.ai.application;

import com.theraply.ai.AiPurpose;
import com.theraply.shared.error.ApiException;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * The daily allowance for one patient's AI calls (section 6.0).
 *
 * <p>A rate limit stops a burst; this stops a slow, expensive month. Both exist because a model
 * call costs real money and nothing else in the product does.
 *
 * <p>Counted in its own transaction on purpose: a call that failed still cost money, so the count
 * must survive the caller rolling back — the same reasoning as the security counters.
 */
@Service
public class AiBudget {

  /** 429, with the code that says the reason is a spent budget rather than a burst. */
  public static class BudgetExhaustedException extends ApiException {

    private static final long serialVersionUID = 1L;

    BudgetExhaustedException(AiPurpose purpose, int limit) {
      super(
          HttpStatus.TOO_MANY_REQUESTS,
          "ai-budget-exhausted",
          Map.of("purpose", purpose.name(), "dailyLimit", limit));
    }
  }

  private final JdbcClient jdbc;
  private final AiProperties properties;
  private final Clock clock;

  AiBudget(JdbcClient jdbc, AiProperties properties, Clock clock) {
    this.jdbc = jdbc;
    this.properties = properties;
    this.clock = clock;
  }

  /**
   * Records one call and refuses it if the day's allowance is gone.
   *
   * <p>Reserves before the call rather than counting after it: a call that is made and then not
   * counted is a call someone paid for and nobody saw.
   */
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void reserve(UUID patientId, AiPurpose purpose) {
    Integer limit = properties.dailyBudget(purpose);
    LocalDate today = LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC);

    int used =
        jdbc.sql(
                """
                insert into ai_usage (patient_id, usage_date, purpose, calls)
                values (?, ?, ?, 1)
                on conflict (patient_id, usage_date, purpose)
                do update set calls = ai_usage.calls + 1
                returning calls
                """)
            .param(patientId)
            .param(java.sql.Date.valueOf(today))
            .param(purpose.name())
            .query(Integer.class)
            .single();

    if (limit != null && used > limit) {
      throw new BudgetExhaustedException(purpose, limit);
    }
  }

  /** Adds the tokens a completed call used, for reporting. Never blocks anything by itself. */
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void recordTokens(UUID patientId, AiPurpose purpose, int inputTokens, int outputTokens) {
    jdbc.sql(
            """
            update ai_usage
               set input_tokens = input_tokens + ?, output_tokens = output_tokens + ?
             where patient_id = ? and usage_date = ? and purpose = ?
            """)
        .param((long) inputTokens)
        .param((long) outputTokens)
        .param(patientId)
        .param(java.sql.Date.valueOf(LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC)))
        .param(purpose.name())
        .update();
  }

  /** How many calls this patient has made today for this purpose. */
  @Transactional(readOnly = true)
  public int usedToday(UUID patientId, AiPurpose purpose) {
    return jdbc.sql(
            "select coalesce(sum(calls), 0) from ai_usage "
                + "where patient_id = ? and usage_date = ? and purpose = ?")
        .param(patientId)
        .param(java.sql.Date.valueOf(LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC)))
        .param(purpose.name())
        .query(Integer.class)
        .single();
  }
}
