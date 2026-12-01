package com.theraply.ai;

import java.time.Duration;
import java.util.List;

/**
 * The seam to a large language model (section 6.0).
 *
 * <p>Everything about a call is in the request: which prompt template asked, which model answers,
 * how many tokens it may use and how long the caller will wait. That makes the call auditable
 * without recording a word of what was said — implementations log the template id and version, the
 * model, latency and token counts, and never the prompt or the completion (N7).
 *
 * <p>Failures are {@link LlmUnavailableException}. Callers on an AI path treat a failure as a
 * refusal to answer, never as an empty answer: the safety pipeline fails closed (N13).
 */
public interface LlmPort {

  /** A message in the conversation sent to the model. */
  record Message(Role role, String content) {
    public enum Role {
      USER,
      ASSISTANT
    }

    /** N7: the content is the patient's own words. */
    @Override
    public String toString() {
      return "Message[role=" + role + "]";
    }
  }

  /**
   * One call.
   *
   * @param templateId the prompt template that produced the system prompt, for logs and metrics
   * @param templateVersion its version, so a change of wording is visible in the logs
   * @param purpose which budget and model configuration this call belongs to
   * @param systemPrompt the rendered system prompt
   * @param messages the conversation, oldest first
   * @param maxOutputTokens upper bound on the answer
   * @param timeout how long the caller is prepared to wait
   * @param jsonOnly true when the model must answer with a single JSON object and nothing else
   */
  record LlmRequest(
      String templateId,
      String templateVersion,
      AiPurpose purpose,
      String systemPrompt,
      List<Message> messages,
      int maxOutputTokens,
      Duration timeout,
      boolean jsonOnly) {

    @Override
    public String toString() {
      return "LlmRequest[templateId="
          + templateId
          + ", version="
          + templateVersion
          + ", purpose="
          + purpose
          + ", messages="
          + messages.size()
          + "]";
    }
  }

  /**
   * One answer.
   *
   * @param text what the model said
   * @param model the model that said it, recorded alongside anything derived from it
   */
  record LlmResponse(String text, String model, int inputTokens, int outputTokens) {

    @Override
    public String toString() {
      return "LlmResponse[model="
          + model
          + ", inputTokens="
          + inputTokens
          + ", outputTokens="
          + outputTokens
          + "]";
    }
  }

  /** Identifier of the model this adapter uses for the purpose, recorded on derived rows. */
  String modelId(AiPurpose purpose);

  /** Sends one request. Implementations must not log the prompt or the completion (N7). */
  LlmResponse complete(LlmRequest request);
}
