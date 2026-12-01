package com.theraply.safety.infra;

import com.theraply.safety.RiskLevel;
import com.theraply.safety.domain.RuleLayer;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Loads the rule layer's lexicon from {@code safety/lexicon.json}.
 *
 * <p>A lexicon that fails to load stops the application rather than leaving the rule layer empty:
 * an empty rule layer would look healthy and assess everything as NONE, which is the worst way for
 * a safety component to fail.
 */
@Configuration(proxyBeanMethods = false)
class LexiconConfig {

  static final String LEXICON = "safety/lexicon.json";

  @Bean
  RuleLayer ruleLayer(ObjectMapper mapper) {
    try (InputStream in = new ClassPathResource(LEXICON).getInputStream()) {
      JsonNode root = mapper.readTree(in);
      Map<String, List<RuleLayer.Entry>> entries = new LinkedHashMap<>();

      root.get("languages")
          .properties()
          .forEach(
              language -> {
                List<RuleLayer.Entry> list = new ArrayList<>();
                for (JsonNode entry : language.getValue()) {
                  list.add(
                      new RuleLayer.Entry(
                          entry.get("term").asString(),
                          RiskLevel.valueOf(entry.get("level").asString()),
                          entry.get("category").asString()));
                }
                entries.put(language.getKey(), list);
              });

      if (entries.values().stream().allMatch(List::isEmpty)) {
        throw new IllegalStateException("The safety lexicon is empty");
      }
      return new RuleLayer(root.get("version").asString(), entries);
    } catch (IOException e) {
      throw new UncheckedIOException("Could not load the safety lexicon", e);
    }
  }
}
