package com.theraply.ai.infra;

import static org.assertj.core.api.Assertions.assertThat;

import com.theraply.AbstractIntegrationTest;
import com.theraply.ai.EmbeddingPort;
import com.theraply.ai.LlmPort;
import com.theraply.safety.RiskClassifier;
import io.qameta.allure.TmsLink;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;

/**
 * The application starts with the real AI adapters selected (ANO-03).
 *
 * <p>Every other test runs on the fakes, so nothing ever built the real adapters: they needed a
 * {@code RestClient.Builder} that Spring Boot 4 only provides with its restclient starter, and the
 * API refused to start the moment real AI was configured. Nothing here calls a provider — the
 * adapters must only be constructible from configuration, with keys from the environment.
 */
@TestPropertySource(
    properties = {
      "theraply.integrations.llm=ollama",
      "theraply.integrations.embeddings=http",
      "theraply.integrations.risk-classifier=llm",
      "theraply.ai.ollama.base-url=https://ollama.com",
      "theraply.ai.ollama.api-key=startup-test-key",
      "theraply.ai.ollama.think=low",
      "theraply.ai.embeddings.url=http://localhost:11434/v1/embeddings",
      "theraply.ai.embeddings.model=bge-m3",
      "theraply.ai.embeddings.dimension=1024",
    })
class RealAiAdaptersStartupTest extends AbstractIntegrationTest {

  @Autowired LlmPort llm;
  @Autowired EmbeddingPort embeddings;
  @Autowired RiskClassifier classifier;

  @Test
  @TmsLink("TC-INT-IA-003")
  @DisplayName(
      "TC-INT-IA-003 The application starts with the real chat, embedding and risk adapters")
  void theApplicationStartsWithTheRealAdapters() {
    assertThat(llm).isInstanceOf(OllamaLlmAdapter.class);
    assertThat(embeddings).isInstanceOf(HttpEmbeddingAdapter.class);
    assertThat(embeddings.dimension()).isEqualTo(1024);
    assertThat(classifier).isInstanceOf(LlmRiskClassifier.class);
  }
}
