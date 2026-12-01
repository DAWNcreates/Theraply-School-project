package com.theraply.shared.time;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/** Production code must use the injected {@code Clock}, never the system clock directly. */
class ClockDisciplineTest {

  private static final Pattern FORBIDDEN =
      Pattern.compile(
          "\\b(Instant|LocalDate|LocalDateTime|LocalTime|ZonedDateTime|OffsetDateTime)\\.now\\(\\s*\\)"
              + "|System\\.currentTimeMillis\\(|new\\s+Date\\(\\s*\\)");

  /** Comments may mention the forbidden calls; only code counts. */
  private static final Pattern COMMENTS = Pattern.compile("(?s)/\\*.*?\\*/|//[^\\n]*");

  @Test
  void mainSourcesNeverReadTheSystemClockDirectly() throws IOException {
    List<String> offenders = new ArrayList<>();
    try (Stream<Path> files = Files.walk(Path.of("src/main/java"))) {
      for (Path file : files.filter(p -> p.toString().endsWith(".java")).toList()) {
        String code = COMMENTS.matcher(Files.readString(file)).replaceAll("");
        if (FORBIDDEN.matcher(code).find()) {
          offenders.add(file.toString());
        }
      }
    }

    assertThat(offenders).as("files using the system clock instead of Clock").isEmpty();
  }
}
