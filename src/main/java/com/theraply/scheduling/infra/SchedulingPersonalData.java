package com.theraply.scheduling.infra;

import com.theraply.shared.privacy.PersonalDataContributor;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Appointments the person took part in (N12).
 *
 * <p>Export only. An appointment is a shared record — it is also in the therapist's diary and
 * behind an invoice — so erasure anonymises the account it points at rather than deleting the row.
 * Calendar feed tokens are revoked, because a token is a live credential rather than a record.
 */
@Component
class SchedulingPersonalData implements PersonalDataContributor {

  private final AppointmentRepository appointments;
  private final CalendarFeedTokenRepository feedTokens;

  SchedulingPersonalData(
      AppointmentRepository appointments, CalendarFeedTokenRepository feedTokens) {
    this.appointments = appointments;
    this.feedTokens = feedTokens;
  }

  @Override
  public String sectionName() {
    return "appointments";
  }

  @Override
  @Transactional(readOnly = true)
  public List<Map<String, Object>> export(UUID userId) {
    List<Map<String, Object>> rows = new ArrayList<>();
    for (var appointment : appointments.findForUser(userId)) {
      Map<String, Object> row = new LinkedHashMap<>();
      row.put("type", "appointment");
      row.put("id", appointment.getId());
      row.put("therapistId", appointment.getTherapistId());
      row.put("startsAt", appointment.getStartsAt());
      row.put("endsAt", appointment.getEndsAt());
      row.put("format", appointment.getFormat());
      row.put("status", appointment.getStatus());
      row.put("cancelReason", appointment.getCancelReason());
      rows.add(row);
    }
    return rows;
  }

  @Override
  @Transactional
  public Map<String, Integer> erase(UUID userId) {
    var tokens = feedTokens.findByUserId(userId);
    feedTokens.deleteAll(tokens);
    return Map.of("calendarFeedTokens", tokens.size());
  }
}
