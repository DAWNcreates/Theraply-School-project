package com.theraply.sessions.infra;

import com.theraply.shared.privacy.PersonalDataContributor;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Sessions the person attended, and the summaries they were shown (N12).
 *
 * <p>Session summaries are included because they are written for the patient to read — that is what
 * separates them from a private note, which lives in {@code clinical}, has no contributor, and
 * never appears in an export (N2). Nothing here is erased: whether a clinical record may be deleted
 * on request is docs/OPEN_QUESTIONS.md #7, and guessing would be worse than waiting.
 */
@Component
class SessionsPersonalData implements PersonalDataContributor {

  private final SessionRepository sessions;
  private final SessionSummaryRepository summaries;

  SessionsPersonalData(SessionRepository sessions, SessionSummaryRepository summaries) {
    this.sessions = sessions;
    this.summaries = summaries;
  }

  @Override
  public String sectionName() {
    return "sessions";
  }

  @Override
  @Transactional(readOnly = true)
  public List<Map<String, Object>> export(UUID userId) {
    List<Map<String, Object>> rows = new ArrayList<>();
    for (var summary : summaries.findByPatientIdOrderByCreatedAtDesc(userId)) {
      Map<String, Object> row = new LinkedHashMap<>();
      row.put("type", "sessionSummary");
      row.put("sessionId", summary.getSessionId());
      row.put("therapistId", summary.getTherapistId());
      row.put("content", summary.getContent());
      row.put("createdAt", summary.getCreatedAt());
      rows.add(row);
    }

    for (var session : sessions.findForUser(userId)) {
      Map<String, Object> row = new LinkedHashMap<>();
      row.put("type", "session");
      row.put("id", session.getId());
      row.put("therapistId", session.getTherapistId());
      row.put("mode", session.getMode());
      row.put("status", session.getStatus());
      row.put("scheduledStart", session.getScheduledStart());
      row.put("startedAt", session.getStartedAt());
      row.put("endedAt", session.getEndedAt());
      row.put("durationSeconds", session.getDurationSeconds());
      rows.add(row);
    }
    return rows;
  }
}
