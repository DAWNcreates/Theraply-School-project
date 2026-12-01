package com.theraply.ai.application;

import com.theraply.ai.AiPurpose;
import java.time.Duration;
import java.util.EnumMap;
import java.util.Map;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * How the AI features behave (sections 6.0–6.3).
 *
 * <p>Model names, token limits and budgets are configuration rather than constants: which model is
 * current changes faster than this codebase does, and a budget is an operational decision.
 *
 * @param models the model id per purpose, passed to the adapter
 * @param maxOutputTokens the answer length cap per purpose
 * @param timeout how long any single call may take
 * @param dailyCallBudget how many calls one patient may make per purpose per day (0 disables the
 *     feature, which is how it stays off until someone decides to pay for it)
 * @param retrieval the personal-RAG retrieval settings
 * @param chunk the excerpt size used when indexing
 */
@ConfigurationProperties(prefix = "theraply.ai")
public record AiProperties(
    Map<AiPurpose, String> models,
    Map<AiPurpose, Integer> maxOutputTokens,
    Duration timeout,
    Map<AiPurpose, Integer> dailyCallBudget,
    Retrieval retrieval,
    Chunk chunk) {

  /**
   * @param topK how many excerpts to retrieve
   * @param minSimilarity below this, an excerpt is not relevant and is not shown to the model
   * @param maxExcerptChars how much of one excerpt reaches the prompt
   */
  public record Retrieval(int topK, double minSimilarity, int maxExcerptChars) {}

  /**
   * @param targetWords roughly 300–500 tokens of prose
   * @param overlapWords enough that a sentence split across two excerpts survives in one of them
   */
  public record Chunk(int targetWords, int overlapWords) {}

  public AiProperties {
    models = models == null ? new EnumMap<>(AiPurpose.class) : new EnumMap<>(models);
    maxOutputTokens =
        maxOutputTokens == null ? new EnumMap<>(AiPurpose.class) : new EnumMap<>(maxOutputTokens);
    dailyCallBudget =
        dailyCallBudget == null ? new EnumMap<>(AiPurpose.class) : new EnumMap<>(dailyCallBudget);
    timeout = timeout == null ? Duration.ofSeconds(30) : timeout;
    retrieval = retrieval == null ? new Retrieval(6, 0.25, 1200) : retrieval;
    chunk = chunk == null ? new Chunk(280, 40) : chunk;
  }

  public String model(AiPurpose purpose) {
    String model = models.get(purpose);
    if (model == null || model.isBlank()) {
      throw new IllegalStateException("No model configured for " + purpose);
    }
    return model;
  }

  public int maxOutputTokens(AiPurpose purpose) {
    return maxOutputTokens.getOrDefault(purpose, 700);
  }

  /** The daily allowance. Absent means unlimited — a budget nobody set is not a budget of zero. */
  public Integer dailyBudget(AiPurpose purpose) {
    return dailyCallBudget.get(purpose);
  }
}
