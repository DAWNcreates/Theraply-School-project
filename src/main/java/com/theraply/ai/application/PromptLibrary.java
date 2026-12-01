package com.theraply.ai.application;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Component;

/**
 * The prompts, loaded from {@code resources/prompts} at startup (section 6.0).
 *
 * <p>Prompts are files rather than string constants for two reasons: a reviewer can read them
 * without reading Java, and every one carries an explicit version that is logged with the call and
 * stored on whatever the call produced. Changing the wording means a new file, so it is always
 * possible to say which words produced a stored insight.
 */
@Component
public class PromptLibrary {

  /** One prompt: its identity, its version and the text sent as the system prompt. */
  public record Prompt(String id, String version, String text) {

    /** The prompt body is long and uninteresting in a log line. */
    @Override
    public String toString() {
      return "Prompt[id=" + id + ", version=" + version + "]";
    }
  }

  private final Map<String, Prompt> prompts = new LinkedHashMap<>();

  PromptLibrary() {
    this("classpath:prompts/*.md");
  }

  PromptLibrary(String pattern) {
    try {
      Resource[] found = new PathMatchingResourcePatternResolver().getResources(pattern);
      for (Resource resource : found) {
        Prompt prompt = parse(resource.getContentAsString(StandardCharsets.UTF_8));
        prompts.put(prompt.id(), prompt);
      }
    } catch (IOException e) {
      throw new UncheckedIOException("Prompts could not be read", e);
    }
    if (prompts.isEmpty()) {
      throw new IllegalStateException("No prompts found: an AI call without a prompt is a bug");
    }
  }

  /** The prompt with this id, or an exception: a missing prompt is a deployment fault. */
  public Prompt require(String id) {
    Prompt prompt = prompts.get(id);
    if (prompt == null) {
      throw new IllegalStateException("No prompt named " + id);
    }
    return prompt;
  }

  /**
   * Splits the YAML-ish front matter from the body. Deliberately minimal — the front matter holds
   * an id and a version, and adding a YAML parser for two fields would be the larger risk.
   */
  private static Prompt parse(String content) {
    String normalised = content.replace("\r\n", "\n");
    if (!normalised.startsWith("---\n")) {
      throw new IllegalStateException("A prompt file must start with front matter");
    }
    int end = normalised.indexOf("\n---\n", 4);
    if (end < 0) {
      throw new IllegalStateException("Unterminated prompt front matter");
    }
    String header = normalised.substring(4, end);
    String body = normalised.substring(end + 5).strip();
    String id = null;
    String version = null;
    for (String line : header.split("\n")) {
      int colon = line.indexOf(':');
      if (colon < 0) {
        continue;
      }
      String key = line.substring(0, colon).strip();
      String value = line.substring(colon + 1).strip();
      if (key.equals("id")) {
        id = value;
      } else if (key.equals("version")) {
        version = value;
      }
    }
    if (id == null || version == null || body.isBlank()) {
      throw new IllegalStateException("A prompt needs an id, a version and a body");
    }
    return new Prompt(id, version, body);
  }
}
