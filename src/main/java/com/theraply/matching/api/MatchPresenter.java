package com.theraply.matching.api;

import com.theraply.matching.MatchFactor;
import com.theraply.matching.api.MatchingDtos.FactorResponse;
import com.theraply.matching.api.MatchingDtos.RecommendationResponse;
import com.theraply.matching.api.MatchingDtos.RunResponse;
import com.theraply.matching.domain.MatchRecord;
import com.theraply.matching.domain.MatchingEngine.FactorScore;
import com.theraply.matching.domain.MatchingEngine.Reason;
import com.theraply.therapists.TherapistsApi.TherapistSummary;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.MessageSource;
import org.springframework.context.NoSuchMessageException;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.stereotype.Component;

/**
 * Turns a stored run into what the client renders.
 *
 * <p>Reasons are stored as codes and translated here, so a run recorded in Phase 3 still reads
 * correctly in a language that is added later, and so the stored run holds no prose to keep in step
 * with translations.
 */
@Component
class MatchPresenter {

  private final MessageSource messages;

  MatchPresenter(MessageSource messages) {
    this.messages = messages;
  }

  RunResponse present(MatchRecord.Run run, Map<UUID, TherapistSummary> summaries) {
    Locale locale = LocaleContextHolder.getLocale();

    List<RecommendationResponse> recommendations = new ArrayList<>();
    for (MatchRecord.Result result : run.results()) {
      TherapistSummary summary = summaries.get(result.therapistId());
      if (summary == null) {
        // The therapist stopped being discoverable since the run: leave them out rather than
        // returning a half-empty card for someone the patient can no longer choose.
        continue;
      }
      recommendations.add(
          new RecommendationResponse(
              result.therapistId(),
              summary.displayName(),
              result.rank(),
              result.score(),
              summary.specializations(),
              summary.approaches(),
              summary.languages(),
              summary.sessionFormats(),
              summary.gender(),
              summary.yearsExperience(),
              summary.lowestPriceMinor(),
              summary.currency(),
              factors(result.factors()),
              reasons(result.reasons(), locale)));
    }

    return new RunResponse(
        run.runId(),
        run.algorithmVersion(),
        run.createdAt(),
        List.copyOf(recommendations),
        messages.getMessage("match.disclaimer", null, locale));
  }

  private static Map<MatchFactor, FactorResponse> factors(Map<MatchFactor, FactorScore> factors) {
    Map<MatchFactor, FactorResponse> response = new EnumMap<>(MatchFactor.class);
    factors.forEach(
        (factor, score) -> response.put(factor, new FactorResponse(score.weight(), score.score())));
    return response;
  }

  private List<String> reasons(List<Reason> reasons, Locale locale) {
    List<String> text = new ArrayList<>();
    for (Reason reason : reasons) {
      String key = "match.reason." + reason.code();
      Object[] args = {String.join(", ", reason.args())};
      try {
        text.add(messages.getMessage(key, args, locale));
      } catch (NoSuchMessageException e) {
        // A missing translation must not cost the patient their recommendation. The completeness
        // test keeps this from happening; this is the fail-safe if one ever slips through.
        text.add(reason.code());
      }
    }
    return List.copyOf(text);
  }
}
