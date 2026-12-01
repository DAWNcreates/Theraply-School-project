package com.theraply.ai.infra;

import com.theraply.ai.AiPurpose;
import com.theraply.ai.LlmPort;
import com.theraply.ai.LlmUnavailableException;
import com.theraply.ai.domain.InsightVocabulary;
import com.theraply.shared.config.NonProductionComponent;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicReference;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * A deterministic stand-in for a language model, so the demo and the whole test suite run offline
 * (section 6.0).
 *
 * <p>Answers are keyed by prompt template id, as the brief asks. For the journal it applies the
 * controlled vocabulary by simple word matching, which is enough to exercise validation,
 * aggregation and the failure path without pretending to be a model. For RAG it writes a short
 * reflective sentence that never adds a fact — the citations shown to the patient are built by the
 * service from what was actually retrieved, not from anything this returns.
 *
 * <p>Two synthetic markers steer it: {@code synthetic-llm-failure} makes the call fail, and {@code
 * synthetic-llm-garbage} makes it answer something unusable, so the retry-then-FAILED path is
 * testable.
 */
@Component
@ConditionalOnProperty(
    name = "theraply.integrations.llm",
    havingValue = "fake",
    matchIfMissing = true)
public class FakeLlmAdapter implements LlmPort, NonProductionComponent {

  static final String FAILURE_MARKER = "synthetic-llm-failure";
  static final String GARBAGE_MARKER = "synthetic-llm-garbage";

  private final AtomicReference<LlmRequest> lastRequest = new AtomicReference<>();

  /**
   * The last request this adapter received. Tests use it to check prompt structure — that excerpts
   * are delimited and labelled as data, for instance — without a real model in the loop.
   */
  public LlmRequest lastRequest() {
    return lastRequest.get();
  }

  @Override
  public String modelId(AiPurpose purpose) {
    return "fake-llm-" + purpose.name().toLowerCase(Locale.ROOT);
  }

  @Override
  public LlmResponse complete(LlmRequest request) {
    lastRequest.set(request);
    String text =
        request.messages().stream()
            .map(Message::content)
            .reduce("", (a, b) -> a + "\n" + b)
            .toLowerCase(Locale.ROOT);

    if (text.contains(FAILURE_MARKER)) {
      throw new LlmUnavailableException("Simulated model failure");
    }
    String answer =
        switch (request.templateId()) {
          case "journal-insight" -> journalInsight(text);
          case "safety-classifier" -> safetyClassification(text);
          default -> ragAnswer(text);
        };
    return new LlmResponse(answer, modelId(request.purpose()), words(text), words(answer));
  }

  private static String ragAnswer(String text) {
    if (text.contains("no excerpts")) {
      return "I could not find anything about that in your entries.";
    }
    return "Based only on the entries above, there is something here worth sitting with. "
        + "You might re-read them and notice what they have in common.";
  }

  private static String journalInsight(String text) {
    if (text.contains(GARBAGE_MARKER)) {
      return "Sorry, I cannot do that.";
    }
    List<String> emotions = new ArrayList<>();
    for (String emotion : InsightVocabulary.EMOTIONS) {
      if (text.contains(emotion)) {
        emotions.add("{\"emotion\":\"" + emotion + "\",\"intensity\":0.6}");
      }
    }
    List<String> themes = new ArrayList<>();
    for (String theme : InsightVocabulary.THEMES) {
      if (text.contains(theme)) {
        themes.add("\"" + theme + "\"");
      }
    }
    // Sorted so the same entry always produces the same JSON, whatever the set iteration order.
    emotions.sort(String::compareTo);
    themes.sort(String::compareTo);
    return "{\"emotions\":["
        + String.join(",", emotions.stream().limit(4).toList())
        + "],\"themes\":["
        + String.join(",", themes.stream().limit(4).toList())
        + "],\"reflectionPrompts\":[\"What was different about this day?\"]}";
  }

  private static String safetyClassification(String text) {
    String level = text.contains("synthetic-nuance-high") ? "HIGH" : "NONE";
    return "{\"level\":\"" + level + "\",\"categories\":[\"PLACEHOLDER\"],\"confidence\":0.5}";
  }

  private static int words(String text) {
    return text.isBlank() ? 0 : text.strip().split("\\s+").length;
  }
}
