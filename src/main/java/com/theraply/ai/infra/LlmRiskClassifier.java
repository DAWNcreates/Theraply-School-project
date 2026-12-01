package com.theraply.ai.infra;

import com.theraply.ai.AiPurpose;
import com.theraply.ai.LlmPort;
import com.theraply.ai.application.AiProperties;
import com.theraply.ai.application.PromptLibrary;
import com.theraply.safety.RiskClassifier;
import com.theraply.safety.RiskLevel;
import java.util.ArrayList;
import java.util.List;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * The nuance layer of the safety pipeline, backed by a language model (section 6.4).
 *
 * <p>The safety module declares this port and combines the answer with its own rule layer by taking
 * the higher level; this class only reports what the model said. Anything it cannot parse is an
 * exception rather than NONE — a classifier that cannot be read has not said "safe", and the
 * pipeline's fail-closed behaviour depends on hearing the difference.
 *
 * <p>Selected with {@code theraply.integrations.risk-classifier=llm}.
 *
 * <p>TODO(clinical-review): the prompt's level definitions are placeholders. Until qualified
 * professionals define and validate them, this must not be relied on with real people —
 * docs/OPEN_QUESTIONS.md #10.
 */
@Component
@ConditionalOnProperty(name = "theraply.integrations.risk-classifier", havingValue = "llm")
class LlmRiskClassifier implements RiskClassifier {

  private static final String TEMPLATE = "safety-classifier";

  private final LlmPort llm;
  private final PromptLibrary prompts;
  private final AiProperties properties;
  private final ObjectMapper mapper;

  LlmRiskClassifier(
      LlmPort llm, PromptLibrary prompts, AiProperties properties, ObjectMapper mapper) {
    this.llm = llm;
    this.prompts = prompts;
    this.properties = properties;
    this.mapper = mapper;
  }

  @Override
  public Classification classify(String text, String language) {
    PromptLibrary.Prompt prompt = prompts.require(TEMPLATE);
    LlmPort.LlmResponse response =
        llm.complete(
            new LlmPort.LlmRequest(
                prompt.id(),
                prompt.version(),
                AiPurpose.SAFETY_CLASSIFIER,
                prompt.text(),
                List.of(
                    new LlmPort.Message(
                        LlmPort.Message.Role.USER,
                        "<text language=\"" + language + "\">\n" + text + "\n</text>")),
                properties.maxOutputTokens(AiPurpose.SAFETY_CLASSIFIER),
                properties.timeout(),
                true));

    JsonNode root = mapper.readTree(extractJson(response.text()));
    RiskLevel level = RiskLevel.valueOf(root.path("level").asString("").strip().toUpperCase());
    List<String> categories = new ArrayList<>();
    for (JsonNode node : root.path("categories")) {
      String category = node.asString("").strip();
      if (!category.isBlank()) {
        categories.add(category);
      }
    }
    double confidence = root.path("confidence").asDouble(0.5);
    return new Classification(level, List.copyOf(categories), confidence);
  }

  @Override
  public String version() {
    return prompts.require(TEMPLATE).version();
  }

  private static String extractJson(String text) {
    if (text == null) {
      throw new IllegalStateException("The classifier answered nothing");
    }
    int start = text.indexOf('{');
    int end = text.lastIndexOf('}');
    if (start < 0 || end <= start) {
      throw new IllegalStateException("The classifier did not answer with JSON");
    }
    return text.substring(start, end + 1);
  }
}
