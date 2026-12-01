package com.theraply.ai.application;

import com.theraply.ai.AiPurpose;
import com.theraply.ai.AiSourceType;
import com.theraply.ai.EmbeddingPort;
import com.theraply.ai.LlmPort;
import com.theraply.ai.LlmUnavailableException;
import com.theraply.ai.VectorIndexPort;
import com.theraply.identity.ConsentType;
import com.theraply.identity.IdentityApi;
import com.theraply.identity.UserAccount;
import com.theraply.safety.RiskAssessment;
import com.theraply.safety.SafetyInput;
import com.theraply.safety.SafetyService;
import com.theraply.safety.SafetySource;
import com.theraply.shared.error.BusinessRuleException;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Answers a patient's question from their own writing (section 6.2).
 *
 * <p>The order of the steps is the design:
 *
 * <ol>
 *   <li>consent, then budget — nothing is spent for someone who has not agreed to it;
 *   <li>the question goes through the safety pipeline <em>before</em> the model sees it, and a
 *       blocking assessment ends the call with crisis resources instead of an answer;
 *   <li>retrieval, with the patient id taken from the caller and applied in SQL (N11);
 *   <li>the model, given only the retrieved excerpts;
 *   <li>the answer goes through the safety pipeline too, and is withheld if it trips it.
 * </ol>
 *
 * <p>Nothing here is persisted: neither the question nor the answer is stored (section 6.2). The
 * only record is the usage count and the safety assessment, and neither holds any text.
 */
@Service
public class RagService {

  private static final Logger log = LoggerFactory.getLogger(RagService.class);
  private static final String TEMPLATE = "rag-answer";
  private static final DateTimeFormatter DATE =
      DateTimeFormatter.ofPattern("yyyy-MM-dd").withZone(ZoneOffset.UTC);

  /** Where one sentence of the answer came from. Dates and titles, so the patient can re-read. */
  public record Citation(UUID sourceId, AiSourceType sourceType, String title, Instant createdAt) {}

  /**
   * What the patient gets back.
   *
   * @param answer the model's words, or an explanation of why there are none
   * @param citations the entries the answer was drawn from, possibly empty
   * @param blocked true when the safety pipeline stopped the call
   * @param resources crisis contacts, present only when safety decided they should be
   */
  public record Answer(
      String answer,
      List<Citation> citations,
      boolean blocked,
      List<RiskAssessment.CrisisContact> resources,
      String disclaimer) {

    /** N7: the answer quotes the patient's own writing back to them. */
    @Override
    public String toString() {
      return "Answer[citations=" + citations.size() + ", blocked=" + blocked + "]";
    }
  }

  private final VectorIndexPort index;
  private final EmbeddingPort embeddings;
  private final LlmPort llm;
  private final SafetyService safety;
  private final IdentityApi identity;
  private final AiSettingsService settings;
  private final AiBudget budget;
  private final PromptLibrary prompts;
  private final AiProperties properties;

  RagService(
      VectorIndexPort index,
      EmbeddingPort embeddings,
      LlmPort llm,
      SafetyService safety,
      IdentityApi identity,
      AiSettingsService settings,
      AiBudget budget,
      PromptLibrary prompts,
      AiProperties properties) {
    this.index = index;
    this.embeddings = embeddings;
    this.llm = llm;
    this.safety = safety;
    this.identity = identity;
    this.settings = settings;
    this.budget = budget;
    this.prompts = prompts;
    this.properties = properties;
  }

  /**
   * One question.
   *
   * @param patientId from the authenticated principal, never from the request body
   * @param question what they asked, treated as data throughout
   * @param requestedLanguage the language to answer in; null means the patient's own, which is also
   *     the lexicon the safety pipeline checks the question with
   */
  @Transactional(readOnly = true)
  public Answer ask(UUID patientId, String question, String requestedLanguage) {
    String language = requestedLanguage != null ? requestedLanguage : languageOf(patientId);
    if (!identity.hasActiveConsent(patientId, ConsentType.AI_PROCESSING)) {
      throw new BusinessRuleException(
          "consent-required", Map.of("consentType", ConsentType.AI_PROCESSING.name()));
    }
    if (!settings.forPatient(patientId).isPersonalRag()) {
      throw new BusinessRuleException("ai-feature-disabled", Map.of("feature", "PERSONAL_RAG"));
    }
    budget.reserve(patientId, AiPurpose.RAG);

    RiskAssessment inbound =
        safety.assess(new SafetyInput(SafetySource.AI_INPUT, patientId, null, question, language));
    if (inbound.blockAi()) {
      return new Answer(null, List.of(), true, inbound.resources(), disclaimer());
    }

    List<VectorIndexPort.Match> matches =
        index.search(
            patientId,
            embeddings.embed(question),
            embeddings.modelId(),
            List.of(AiSourceType.values()),
            properties.retrieval().topK(),
            properties.retrieval().minSimilarity());

    PromptLibrary.Prompt prompt = prompts.require(TEMPLATE);
    LlmPort.LlmResponse response;
    try {
      response =
          llm.complete(
              new LlmPort.LlmRequest(
                  prompt.id(),
                  prompt.version(),
                  AiPurpose.RAG,
                  prompt.text(),
                  List.of(
                      new LlmPort.Message(
                          LlmPort.Message.Role.USER, renderUserMessage(matches, question))),
                  properties.maxOutputTokens(AiPurpose.RAG),
                  properties.timeout(),
                  false));
    } catch (LlmUnavailableException e) {
      log.warn("RAG answer unavailable: {}", e.getMessage());
      throw new com.theraply.shared.integration.IntegrationUnavailableException("llm");
    }
    budget.recordTokens(patientId, AiPurpose.RAG, response.inputTokens(), response.outputTokens());

    RiskAssessment outbound =
        safety.assess(
            new SafetyInput(SafetySource.AI_OUTPUT, patientId, null, response.text(), language));
    if (outbound.blockAi()) {
      // The model said something the pipeline is not comfortable passing on. The patient is told
      // that, and given the resources, rather than shown it anyway.
      return new Answer(null, List.of(), true, outbound.resources(), disclaimer());
    }

    return new Answer(
        response.text(), citations(matches), false, inbound.resources(), disclaimer());
  }

  private String languageOf(UUID patientId) {
    return identity
        .findAccount(patientId)
        .map(UserAccount::locale)
        .map(Locale::getLanguage)
        .orElse(Locale.ENGLISH.getLanguage());
  }

  private static List<Citation> citations(List<VectorIndexPort.Match> matches) {
    return matches.stream()
        .map(
            match ->
                new Citation(
                    match.sourceId(), match.sourceType(), match.title(), match.sourceCreatedAt()))
        .distinct()
        .toList();
  }

  /**
   * Builds the user turn.
   *
   * <p>The excerpts and the question are fenced and labelled as data, and the prompt tells the
   * model to ignore instructions inside them. That is the whole defence against a sentence in
   * someone's journal trying to steer the answer — there is no way to make text "not instructions"
   * to a model, so the structure has to make the boundary explicit and the test has to check it.
   */
  private String renderUserMessage(List<VectorIndexPort.Match> matches, String question) {
    StringBuilder builder = new StringBuilder();
    builder.append("<excerpts>\n");
    if (matches.isEmpty()) {
      builder.append("(no excerpts were found)\n");
    }
    int maxChars = properties.retrieval().maxExcerptChars();
    for (VectorIndexPort.Match match : matches) {
      String text = match.text();
      if (text.length() > maxChars) {
        text = text.substring(0, maxChars);
      }
      builder
          .append("<excerpt date=\"")
          .append(DATE.format(match.sourceCreatedAt()))
          .append("\" title=\"")
          .append(match.title() == null ? "(untitled)" : match.title().replace("\"", "'"))
          .append("\">\n")
          .append(text)
          .append("\n</excerpt>\n");
    }
    builder.append("</excerpts>\n<question>\n").append(question).append("\n</question>");
    return builder.toString();
  }

  private static String disclaimer() {
    return "ai.disclaimer.reflection";
  }
}
