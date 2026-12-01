package com.theraply.scheduling.infra;

import static org.assertj.core.api.Assertions.assertThat;

import com.theraply.scheduling.domain.Appointment;
import com.theraply.shared.money.Money;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * The calendar export. What matters here is not that it parses but that it says as little as
 * possible: these entries are synchronised into phones, work calendars and shared family calendars,
 * well outside anything this application controls (N7).
 */
class IcsWriterTest {

  private static final Instant NOW = Instant.parse("2026-06-01T10:00:00Z");

  private final IcsWriter writer = new IcsWriter();

  private static Appointment appointment(SessionFormat format) {
    return new Appointment(
        UUID.randomUUID(),
        UUID.randomUUID(),
        Instant.parse("2026-06-10T13:00:00Z"),
        Instant.parse("2026-06-10T13:50:00Z"),
        ZoneId.of("Europe/Paris"),
        format,
        Money.of(6000, "EUR"),
        true,
        null,
        NOW);
  }

  @Test
  void theDocumentIsAWellFormedCalendar() {
    String ics = writer.write(List.of(appointment(SessionFormat.VIDEO)), NOW);

    assertThat(ics).startsWith("BEGIN:VCALENDAR\r\n").endsWith("END:VCALENDAR\r\n");
    assertThat(ics).contains("VERSION:2.0").contains("BEGIN:VEVENT").contains("END:VEVENT");
    assertThat(ics).contains("DTSTART:20260610T130000Z").contains("DTEND:20260610T135000Z");
    assertThat(ics).contains("STATUS:CONFIRMED");
  }

  @Test
  void everyLineEndsWithCarriageReturnLineFeed() {
    String ics = writer.write(List.of(appointment(SessionFormat.VIDEO)), NOW);

    for (String line : ics.split("\r\n")) {
      assertThat(line).doesNotContain("\n").doesNotContain("\r");
    }
    assertThat(ics.replace("\r\n", "")).doesNotContain("\n");
  }

  /** N7: a calendar entry leaves the platform, so it names nobody and says nothing clinical. */
  @Test
  void theEntryNamesNobodyAndRevealsNothingClinical() {
    Appointment appointment = appointment(SessionFormat.VIDEO);

    String ics = writer.write(List.of(appointment), NOW);

    assertThat(ics)
        .doesNotContain(appointment.getPatientId().toString())
        .doesNotContain(appointment.getTherapistId().toString());
    // Nor the price, which would say something about the care being received.
    assertThat(ics).doesNotContain("6000").doesNotContain("EUR");
    assertThat(ics).contains("Therapy session (VIDEO)");
  }

  @Test
  void aCancelledAppointmentIsExportedAsCancelledSoClientsRemoveIt() {
    Appointment appointment = appointment(SessionFormat.AUDIO);
    appointment.cancel(UUID.randomUUID(), "Something came up", NOW);

    String ics = writer.write(List.of(appointment), NOW);

    assertThat(ics).contains("STATUS:CANCELLED");
    // The reason is free text written by a person and never belongs in an export.
    assertThat(ics).doesNotContain("Something came up");
  }

  @Test
  void anEmptyCalendarIsStillValid() {
    String ics = writer.write(List.of(), NOW);

    assertThat(ics).contains("BEGIN:VCALENDAR").contains("END:VCALENDAR").doesNotContain("VEVENT");
  }

  /**
   * RFC 5545 §3.1 caps a content line at 75 octets. No line this writer currently produces comes
   * close — the longest, the UID, is 49 characters — so the folding code is a safeguard for content
   * that grows later rather than something exercised today. This asserts the invariant that
   * actually matters to a calendar client.
   */
  @Test
  void noContentLineExceedsTheOctetLimit() {
    String ics = writer.write(List.of(appointment(SessionFormat.VIDEO)), NOW);

    for (String line : ics.split("\r\n")) {
      assertThat(line.getBytes(java.nio.charset.StandardCharsets.UTF_8).length)
          .as("line exceeds the 75-octet limit: %s", line)
          .isLessThanOrEqualTo(75);
    }
  }
}
