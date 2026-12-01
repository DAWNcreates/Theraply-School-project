package com.theraply.ai.application;

import com.theraply.ai.AiPurpose;
import com.theraply.ai.LlmPort;
import com.theraply.ai.LlmUnavailableException;
import com.theraply.ai.domain.InsightEmotion;
import com.theraply.ai.domain.InsightVocabulary;
import com.theraply.ai.domain.JournalInsight;
import com.theraply.ai.infra.JournalInsightRepository;
import com.theraply.identity.ConsentType;
import com.theraply.identity.IdentityApi;
import com.theraply.shared.error.NotFoundException;
import com.theraply.wellbeing.WellbeingApi;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Turns a journal entry into controlled-vocabulary emotions and themes (section 6.3).
 *
 * <p>Opt-in and consent-gated, and deliberately conservative about what it keeps: the model's
 * answer is parsed, filtered against {@link InsightVocabulary} and discarded if it does not fit.
 * One retry, then the insight is marked FAILED — a patient is shown "no insight" rather than
 * something the model improvised.
 *
 * <p>Writing is never blocked by any of this. The entry is already saved when this runs (N13).
 */
@Service
public class SmartJournalService {

  private static final Logger log = LoggerFactory.getLogger(SmartJournalService.class);
  private static final String TEMPLATE = "journal-insight";
  private static final int MAX_ATTEMPTS = 2;

  private final JournalInsightRepository insights;
  private final WellbeingApi wellbeing;
  private final IdentityApi identity;
  private final AiSettingsService settings;
  private final AiBudget budget;
  private final LlmPort llm;
  private final PromptLibrary prompts;
  private final AiProperties properties;
  private final ObjectMapper mapper;
  private final org.springframework.jdbc.core.simple.JdbcClient jdbc;
  private final Clock clock;

  SmartJournalService(
      JournalInsightRepository insights,
      WellbeingApi wellbeing,
      IdentityApi identity,
      AiSettingsService settings,
      AiBudget budget,
      LlmPort llm,
      PromptLibrary prompts,
      AiProperties properties,
      ObjectMapper mapper,
      org.springframework.jdbc.core.simple.JdbcClient jdbc,
      Clock clock) {
    this.insights = insights;
    this.wellbeing = wellbeing;
    this.identity = identity;
    this.settings = settings;
    this.budget = budget;
    this.llm = llm;
    this.prompts = prompts;
    this.properties = properties;
    this.mapper = mapper;
    this.jdbc = jdbc;
    this.clock = clock;
  }

  /** True when this patient has asked for the smart journal and may have it (N4, N11). */
  public boolean isEnabled(UUID patientId) {
    return settings.forPatient(patientId).isSmartJournal()
        && identity.hasActiveConsent(patientId, ConsentType.AI_PROCESSING);
  }

  /**
   * Analyses one entry, replacing any previous analysis of it.
   *
   * @return the insight, or empty when the feature is off for this patient
   */
  @Transactional
  public Optional<JournalInsight> analyse(UUID entryId, UUID patientId) {
    if (!isEnabled(patientId)) {
      insights.findByEntryId(entryId).ifPresent(insights::delete);
      return Optional.empty();
    }
    Optional<WellbeingApi.JournalSource> source = wellbeing.journalEntryForAi(entryId, patientId);
    if (source.isEmpty()) {
      insights.findByEntryId(entryId).ifPresent(insights::delete);
      return Optional.empty();
    }

    JournalInsight insight = claim(entryId, patientId);
    insight.reset(clock.instant());

    PromptLibrary.Prompt prompt = prompts.require(TEMPLATE);
    String entryText = render(source.get());

    for (int attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      insight.startAttempt(clock.instant());
      try {
        budget.reserve(patientId, AiPurpose.JOURNAL_INSIGHT);
        LlmPort.LlmResponse response =
            llm.complete(
                new LlmPort.LlmRequest(
                    prompt.id(),
                    prompt.version(),
                    AiPurpose.JOURNAL_INSIGHT,
                    prompt.text(),
                    List.of(new LlmPort.Message(LlmPort.Message.Role.USER, entryText)),
                    properties.maxOutputTokens(AiPurpose.JOURNAL_INSIGHT),
                    properties.timeout(),
                    true));
        budget.recordTokens(
            patientId, AiPurpose.JOURNAL_INSIGHT, response.inputTokens(), response.outputTokens());

        Parsed parsed = parse(response.text());
        insight.complete(
            parsed.emotions(),
            parsed.themes(),
            parsed.reflectionPrompts().isEmpty()
                ? null
                : String.join("\n", parsed.reflectionPrompts()),
            response.model(),
            prompt.version(),
            clock.instant());
        return Optional.of(insights.save(insight));
      } catch (LlmUnavailableException | InvalidInsightException e) {
        // No entry text and no model output in the log line: the reason, and nothing else (N7).
        log.warn(
            "Journal insight attempt {} failed for entry {}: {}",
            attempt,
            entryId,
            e.getClass().getSimpleName());
        if (attempt == MAX_ATTEMPTS) {
          insight.fail(
              e instanceof InvalidInsightException ? "invalid-response" : "model-unavailable",
              clock.instant());
          return Optional.of(insights.save(insight));
        }
      }
    }
    return Optional.of(insights.save(insight));
  }

  /**
   * The row for this entry, creating it if it is not there yet.
   *
   * <p>Two edits in quick succession produce two events, and both may find no row. The unique index
   * on {@code entry_id} settles that race — the loser takes the winner's row rather than failing —
   * which is the same rule the rest of the codebase follows for races that must have exactly one
   * winner.
   */
  private JournalInsight claim(UUID entryId, UUID patientId) {
    Instant now = clock.instant();
    jdbc.sql(
            """
            insert into ai_insight (id, entry_id, patient_id, status, attempts, created_at,
                                    updated_at)
            values (?, ?, ?, 'PENDING', 0, ?, ?)
            on conflict (entry_id) do nothing
            """)
        .param(UUID.randomUUID())
        .param(entryId)
        .param(patientId)
        .param(java.sql.Timestamp.from(now))
        .param(java.sql.Timestamp.from(now))
        .update();
    return insights.findByEntryId(entryId).orElseThrow(NotFoundException::new);
  }

  /** The insight for one entry, for its owner. */
  @Transactional(readOnly = true)
  public JournalInsight requireForPatient(UUID entryId, UUID patientId) {
    return insights
        .findByEntryId(entryId)
        .filter(insight -> insight.getPatientId().equals(patientId))
        .orElseThrow(NotFoundException::new);
  }

  @Transactional(readOnly = true)
  public List<JournalInsight> forPatient(UUID patientId) {
    return insights.findByPatientIdOrderByCreatedAtDesc(patientId);
  }

  /** Removes the analysis of one entry, because the entry is gone (N3). */
  @Transactional
  public void removeForEntry(UUID entryId) {
    insights.deleteByEntryId(entryId);
  }

  /** Removes everything for a patient, on consent withdrawal or erasure (N4, N12). */
  @Transactional
  public void purge(UUID patientId) {
    insights.deleteByPatientId(patientId);
  }

  private static String render(WellbeingApi.JournalSource source) {
    String title = source.title() == null ? "" : source.title() + "\n";
    return "<entry>\n" + title + source.body() + "\n</entry>";
  }

  /** The model answered something that is not a usable insight. */
  private static class InvalidInsightException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    InvalidInsightException(String message) {
      super(message);
    }
  }

  private record Parsed(
      List<InsightEmotion> emotions, List<String> themes, List<String> reflectionPrompts) {}

  /**
   * Parses and filters the model's JSON.
   *
   * <p>Everything outside the vocabulary is dropped rather than stored under a "other" label: a
   * label the product cannot explain or translate has no business being shown to a patient.
   */
  private Parsed parse(String text) {
    JsonNode root;
    try {
      root = mapper.readTree(extractJson(text));
    } catch (RuntimeException e) {
      throw new InvalidInsightException("not JSON");
    }
    if (!root.isObject()) {
      throw new InvalidInsightException("not an object");
    }

    List<InsightEmotion> emotions = new ArrayList<>();
    JsonNode emotionsNode = root.get("emotions");
    if (emotionsNode != null && emotionsNode.isArray()) {
      for (JsonNode node : emotionsNode) {
        String name = node.path("emotion").asString("").strip().toLowerCase(java.util.Locale.ROOT);
        if (!InsightVocabulary.EMOTIONS.contains(name)) {
          continue;
        }
        double intensity = node.path("intensity").asDouble(0.5);
        emotions.add(new InsightEmotion(name, intensity));
      }
    }

    List<String> themeCandidates = new ArrayList<>();
    JsonNode themesNode = root.get("themes");
    if (themesNode != null && themesNode.isArray()) {
      for (JsonNode node : themesNode) {
        themeCandidates.add(node.asString(""));
      }
    }
    List<String> themes = InsightVocabulary.filterThemes(themeCandidates);

    List<String> reflection = new ArrayList<>();
    JsonNode promptsNode = root.get("reflectionPrompts");
    if (promptsNode != null && promptsNode.isArray()) {
      for (JsonNode node : promptsNode) {
        String question = node.asString("").strip();
        if (!question.isBlank() && reflection.size() < 2) {
          reflection.add(question);
        }
      }
    }

    if (emotions.isEmpty() && themes.isEmpty()) {
      // Nothing in the vocabulary matched. That is either a model that ignored the instructions or
      // an entry with nothing to label; either way there is no insight worth storing.
      throw new InvalidInsightException("nothing in the vocabulary");
    }
    return new Parsed(List.copyOf(emotions), themes, List.copyOf(reflection));
  }

  /** Tolerates a model that wraps its JSON in prose or a code fence, and nothing more. */
  private static String extractJson(String text) {
    if (text == null) {
      throw new InvalidInsightException("empty answer");
    }
    int start = text.indexOf('{');
    int end = text.lastIndexOf('}');
    if (start < 0 || end <= start) {
      throw new InvalidInsightException("no JSON object");
    }
    return text.substring(start, end + 1);
  }
}
