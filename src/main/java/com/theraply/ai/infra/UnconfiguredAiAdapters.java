package com.theraply.ai.infra;

import com.theraply.ai.AiPurpose;
import com.theraply.ai.EmbeddingPort;
import com.theraply.ai.LlmPort;
import com.theraply.ai.LlmUnavailableException;
import java.util.List;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Placeholders for when no AI provider is configured.
 *
 * <p>They exist so the application starts without one — most of the product has nothing to do with
 * AI and must not be held hostage by it — and they always fail, so nothing silently degrades into a
 * made-up answer. Every AI feature treats this failure as "no answer", which is the only honest
 * outcome, and the safety pipeline stays closed (N13).
 */
@Configuration(proxyBeanMethods = false)
class UnconfiguredAiAdapters {

  @Bean
  @ConditionalOnMissingBean(LlmPort.class)
  LlmPort unconfiguredLlm() {
    return new LlmPort() {
      @Override
      public String modelId(AiPurpose purpose) {
        return "unconfigured";
      }

      @Override
      public LlmResponse complete(LlmRequest request) {
        throw new LlmUnavailableException("No language model is configured");
      }
    };
  }

  @Bean
  @ConditionalOnMissingBean(EmbeddingPort.class)
  EmbeddingPort unconfiguredEmbeddings() {
    return new EmbeddingPort() {
      @Override
      public String modelId() {
        return "unconfigured";
      }

      @Override
      public int dimension() {
        return 0;
      }

      @Override
      public float[] embed(String text) {
        throw new com.theraply.shared.integration.IntegrationUnavailableException("embeddings");
      }

      @Override
      public List<float[]> embedAll(List<String> texts) {
        throw new com.theraply.shared.integration.IntegrationUnavailableException("embeddings");
      }
    };
  }
}
