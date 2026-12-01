package com.theraply.scheduling.infra;

import com.theraply.scheduling.AppointmentStatus;
import com.theraply.scheduling.domain.Appointment;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import org.springframework.stereotype.Component;

/**
 * Renders appointments as an iCalendar document (RFC 5545), for a single download or a subscription
 * feed (section 5.6).
 *
 * <p>Calendar entries land in third-party clients — a phone, a work Outlook account, a shared
 * family calendar — so they say only that there is a session, at what time, in what format. No
 * patient name, no therapist name, no concern, no notes (N7). Anyone who needs to know who it is
 * with can open the app.
 */
@Component
public class IcsWriter {

  private static final DateTimeFormatter UTC_STAMP =
      DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'", Locale.ROOT).withZone(ZoneOffset.UTC);

  /** Folded at 75 octets as the specification requires; most clients tolerate more, some do not. */
  private static final int LINE_LIMIT = 75;

  public String write(List<Appointment> appointments, Instant now) {
    StringBuilder ics = new StringBuilder();
    line(ics, "BEGIN:VCALENDAR");
    line(ics, "VERSION:2.0");
    line(ics, "PRODID:-//Theraply//Appointments//EN");
    line(ics, "CALSCALE:GREGORIAN");
    line(ics, "METHOD:PUBLISH");

    for (Appointment appointment : appointments) {
      line(ics, "BEGIN:VEVENT");
      line(ics, "UID:" + appointment.getId() + "@theraply");
      line(ics, "DTSTAMP:" + UTC_STAMP.format(now));
      line(ics, "DTSTART:" + UTC_STAMP.format(appointment.getStartsAt()));
      line(ics, "DTEND:" + UTC_STAMP.format(appointment.getEndsAt()));
      line(ics, "SUMMARY:" + escape("Therapy session (" + appointment.getFormat() + ")"));
      line(ics, "STATUS:" + icsStatus(appointment.getStatus()));
      line(ics, "TRANSP:OPAQUE");
      line(ics, "END:VEVENT");
    }

    line(ics, "END:VCALENDAR");
    return ics.toString();
  }

  private static String icsStatus(AppointmentStatus status) {
    return switch (status) {
      case CONFIRMED, COMPLETED -> "CONFIRMED";
      case REQUESTED -> "TENTATIVE";
      case CANCELLED, RESCHEDULED, NO_SHOW -> "CANCELLED";
    };
  }

  /** RFC 5545 §3.3.11: backslash, semicolon, comma and newline are special in a text value. */
  private static String escape(String value) {
    return value.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n");
  }

  /** Content lines are CRLF-terminated and folded with a leading space on continuations. */
  private static void line(StringBuilder ics, String content) {
    String remaining = content;
    boolean first = true;
    while (remaining.length() > LINE_LIMIT) {
      int cut = first ? LINE_LIMIT : LINE_LIMIT - 1;
      ics.append(first ? "" : " ").append(remaining, 0, cut).append("\r\n");
      remaining = remaining.substring(cut);
      first = false;
    }
    ics.append(first ? "" : " ").append(remaining).append("\r\n");
  }
}
