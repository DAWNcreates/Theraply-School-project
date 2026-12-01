package com.theraply.ai.api;

import com.theraply.ai.AiSourceType;
import com.theraply.ai.application.AiSettingsService;
import com.theraply.ai.application.ContentRecommendationService;
import com.theraply.ai.application.InsightDashboardService;
import com.theraply.ai.application.RagService;
import com.theraply.ai.application.SmartJournalService;
import com.theraply.ai.domain.AiPatientSetting;
import com.theraply.ai.domain.JournalInsight;
import com.theraply.safety.RiskAssessment;
import com.theraply.shared.ratelimit.RateLimited;
import com.theraply.shared.security.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The patient's own AI features (sections 6.2, 6.3).
 *
 * <p>Patients only, and every route works on the caller's own material: the patient id comes from
 * the principal and is never accepted from the client. A therapist has no route here at all — an
 * insight belongs to the person whose entry it describes, and the personal index is theirs alone.
 */
@RestController
@RequestMapping("/api/v1/ai")
@PreAuthorize("hasRole('PATIENT')")
@Validated
@Tag(name = "AI")
class AiController {

  @Schema(description = "A question about the patient's own writing.")
  record AskRequest(
      @NotBlank @Size(max = 1000) String question,
      @Pattern(regexp = "en|fr", message = "must be en or fr") String language) {

    /** N7: the question is the patient's own words. */
    @Override
    public String toString() {
      return "AskRequest[language=" + language + "]";
    }
  }

  record CitationResponse(
      UUID sourceId, AiSourceType sourceType, String title, Instant createdAt) {}

  @Schema(
      description =
          "An answer drawn only from the patient's own entries. `blocked` means the safety "
              + "pipeline stopped the exchange and resources are offered instead of an answer.")
  record AnswerResponse(
      String answer,
      List<CitationResponse> citations,
      boolean blocked,
      List<RiskAssessment.CrisisContact> resources,
      String disclaimer) {

    static AnswerResponse of(RagService.Answer answer, String disclaimer) {
      return new AnswerResponse(
          answer.answer(),
          answer.citations().stream()
              .map(
                  c -> new CitationResponse(c.sourceId(), c.sourceType(), c.title(), c.createdAt()))
              .toList(),
          answer.blocked(),
          answer.resources(),
          disclaimer);
    }

    @Override
    public String toString() {
      return "AnswerResponse[citations=" + citations.size() + ", blocked=" + blocked + "]";
    }
  }

  record SettingsRequest(Boolean smartJournal, Boolean personalRag) {}

  record SettingsResponse(boolean smartJournal, boolean personalRag) {
    static SettingsResponse of(AiPatientSetting setting) {
      return new SettingsResponse(setting.isSmartJournal(), setting.isPersonalRag());
    }
  }

  record EmotionResponse(String emotion, double intensity) {}

  @Schema(description = "What the smart journal made of one entry. Never a diagnosis.")
  record InsightResponse(
      UUID entryId,
      JournalInsight.Status status,
      List<EmotionResponse> emotions,
      List<String> themes,
      List<String> reflectionPrompts,
      String failureCode,
      Instant createdAt,
      String disclaimer) {

    static InsightResponse of(JournalInsight insight, String disclaimer) {
      String prompts = insight.getReflectionPrompts();
      return new InsightResponse(
          insight.getEntryId(),
          insight.getStatus(),
          insight.getEmotions().stream()
              .map(e -> new EmotionResponse(e.getEmotion(), e.getIntensity()))
              .toList(),
          insight.getThemes(),
          prompts == null ? List.of() : List.of(prompts.split("\n")),
          insight.getFailureCode(),
          insight.getCreatedAt(),
          disclaimer);
    }
  }

  record WeekResponse(
      LocalDate weekStart,
      int entriesAnalysed,
      List<InsightDashboardService.EmotionSummary> emotions,
      List<InsightDashboardService.ThemeSummary> themes) {}

  @Schema(
      description =
          "Counts over the patient's own insights. A recurring theme is one seen in at least two "
              + "different weeks — a count, not a finding.")
  record DashboardResponse(
      List<WeekResponse> weeks,
      List<InsightDashboardService.RecurringTheme> recurringThemes,
      String disclaimer) {}

  @Schema(description = "A library item suggested from what the patient has been writing about.")
  record SuggestionResponse(
      UUID itemId,
      String title,
      String summary,
      String type,
      String language,
      java.util.Set<String> topics,
      boolean requiresPlan,
      double similarity) {

    static SuggestionResponse of(ContentRecommendationService.Suggestion suggestion) {
      var item = suggestion.item();
      return new SuggestionResponse(
          item.itemId(),
          item.title(),
          item.summary(),
          item.type(),
          item.language(),
          item.topics(),
          item.requiresFeature() != null,
          suggestion.similarity());
    }
  }

  private final RagService rag;
  private final SmartJournalService smartJournal;
  private final InsightDashboardService dashboard;
  private final AiSettingsService settings;
  private final ContentRecommendationService recommendations;
  private final MessageSource messages;

  /** The disclaimer every AI answer carries. Resolved here, in the caller's language. */
  private static final String REFLECTION = "ai.disclaimer.reflection";

  AiController(
      RagService rag,
      SmartJournalService smartJournal,
      InsightDashboardService dashboard,
      AiSettingsService settings,
      ContentRecommendationService recommendations,
      MessageSource messages) {
    this.rag = rag;
    this.smartJournal = smartJournal;
    this.dashboard = dashboard;
    this.settings = settings;
    this.recommendations = recommendations;
    this.messages = messages;
  }

  /** A message key as the text a person reads, falling back to the key if none is defined. */
  private String disclaimer(String key) {
    return messages.getMessage(key, null, key, LocaleContextHolder.getLocale());
  }

  @PostMapping("/ask")
  @RateLimited(value = "ai", scope = RateLimited.Scope.USER)
  @Operation(
      summary = "Ask a question about your own entries",
      description =
          "Consent-gated and safety-checked on the way in and out. Answers cite the entries they "
              + "came from, and say so when nothing relevant was found.")
  AnswerResponse ask(@Valid @RequestBody AskRequest request) {
    RagService.Answer answer =
        rag.ask(CurrentUser.require().id(), request.question(), request.language());
    return AnswerResponse.of(answer, disclaimer(answer.disclaimer()));
  }

  @GetMapping("/settings")
  @Operation(summary = "My AI settings")
  SettingsResponse settings() {
    return SettingsResponse.of(settings.forPatient(CurrentUser.require().id()));
  }

  @PutMapping("/settings")
  @Operation(
      summary = "Change my AI settings",
      description = "Turning the personal index off stops new entries being indexed.")
  SettingsResponse updateSettings(@Valid @RequestBody SettingsRequest request) {
    return SettingsResponse.of(
        settings.update(CurrentUser.require().id(), request.smartJournal(), request.personalRag()));
  }

  @GetMapping("/journal/insights")
  @Operation(summary = "My journal insights")
  List<InsightResponse> insights() {
    return smartJournal.forPatient(CurrentUser.require().id()).stream()
        .map(insight -> InsightResponse.of(insight, disclaimer(REFLECTION)))
        .toList();
  }

  @GetMapping("/journal/entries/{entryId}/insight")
  @Operation(summary = "The insight for one entry")
  InsightResponse insight(@PathVariable UUID entryId) {
    return InsightResponse.of(
        smartJournal.requireForPatient(entryId, CurrentUser.require().id()),
        disclaimer(REFLECTION));
  }

  @GetMapping("/journal/dashboard")
  @Operation(
      summary = "My weekly patterns",
      description = "Computed in SQL over stored insights, not by a model.")
  DashboardResponse dashboard(@RequestParam(defaultValue = "8") @Min(1) @Max(52) int weeks) {
    UUID patientId = CurrentUser.require().id();
    List<WeekResponse> byWeek =
        dashboard.weekly(patientId, weeks).stream()
            .map(
                week ->
                    new WeekResponse(
                        week.weekStart(), week.entriesAnalysed(), week.emotions(), week.themes()))
            .toList();
    return new DashboardResponse(
        byWeek, dashboard.recurringThemes(patientId, weeks), disclaimer(REFLECTION));
  }

  @GetMapping("/content/recommendations")
  @Operation(
      summary = "Library items similar to what I have been writing about",
      description =
          "Empty when AI processing is not consented to, the personal index is off, or there is "
              + "nothing written yet. The rule-based library recommendations still work in that "
              + "case.")
  List<SuggestionResponse> contentRecommendations(
      @RequestParam(defaultValue = "5") @Min(1) @Max(20) int limit) {
    return recommendations.recommend(CurrentUser.require().id(), limit).stream()
        .map(SuggestionResponse::of)
        .toList();
  }
}
