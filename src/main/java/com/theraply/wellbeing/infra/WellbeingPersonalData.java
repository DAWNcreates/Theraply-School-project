package com.theraply.wellbeing.infra;

import com.theraply.shared.privacy.PersonalDataContributor;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * The patient's own writing, for export and erasure (N12).
 *
 * <p>Read through the JPA repositories rather than SQL, because these columns are encrypted: an
 * export of ciphertext would be an export of nothing.
 */
@Component
class WellbeingPersonalData implements PersonalDataContributor {

  private final JournalEntryRepository journal;
  private final JournalShareRepository shares;
  private final CheckInRepository checkIns;
  private final WorksheetSubmissionRepository submissions;
  private final GoalRepository goals;

  WellbeingPersonalData(
      JournalEntryRepository journal,
      JournalShareRepository shares,
      CheckInRepository checkIns,
      WorksheetSubmissionRepository submissions,
      GoalRepository goals) {
    this.journal = journal;
    this.shares = shares;
    this.checkIns = checkIns;
    this.submissions = submissions;
    this.goals = goals;
  }

  @Override
  public String sectionName() {
    return "wellbeing";
  }

  @Override
  @Transactional(readOnly = true)
  public List<Map<String, Object>> export(UUID userId) {
    List<Map<String, Object>> rows = new ArrayList<>();

    for (var entry : journal.findByPatientIdOrderByCreatedAtDesc(userId)) {
      Map<String, Object> row = new LinkedHashMap<>();
      row.put("type", "journalEntry");
      row.put("id", entry.getId());
      row.put("title", entry.getTitle());
      row.put("body", entry.getBody());
      row.put("mood", entry.getMood());
      row.put("tags", entry.getTags());
      row.put("createdAt", entry.getCreatedAt());
      rows.add(row);
    }

    for (var checkIn : checkIns.findByPatientIdOrderByOccurredAtDesc(userId)) {
      Map<String, Object> row = new LinkedHashMap<>();
      row.put("type", "checkIn");
      row.put("occurredAt", checkIn.getOccurredAt());
      row.put("mood", checkIn.getMood());
      row.put("anxiety", checkIn.getAnxiety());
      row.put("stress", checkIn.getStress());
      row.put("sleepHours", checkIn.getSleepHours());
      row.put("energy", checkIn.getEnergy());
      row.put("socialActivity", checkIn.getSocialActivity());
      row.put("exerciseMinutes", checkIn.getExerciseMinutes());
      row.put("note", checkIn.getNote());
      rows.add(row);
    }

    for (var submission : submissions.findByPatientId(userId)) {
      Map<String, Object> row = new LinkedHashMap<>();
      row.put("type", "worksheetSubmission");
      row.put("assignmentId", submission.getAssignmentId());
      row.put("answers", submission.getAnswers());
      row.put("submittedAt", submission.getSubmittedAt());
      rows.add(row);
    }

    for (var goal : goals.findByPatientIdOrderByCreatedAtDesc(userId)) {
      Map<String, Object> row = new LinkedHashMap<>();
      row.put("type", "goal");
      row.put("id", goal.getId());
      row.put("title", goal.getTitle());
      row.put("status", goal.getStatus());
      row.put("createdAt", goal.getCreatedAt());
      rows.add(row);
    }
    return rows;
  }

  @Override
  @Transactional
  public Map<String, Integer> erase(UUID userId) {
    Map<String, Integer> removed = new HashMap<>();

    var entries = journal.findByPatientIdOrderByCreatedAtDesc(userId);
    for (var entry : entries) {
      shares.deleteByIdEntryId(entry.getId());
    }
    journal.deleteAll(entries);
    removed.put("journalEntries", entries.size());

    var patientCheckIns = checkIns.findByPatientIdOrderByOccurredAtDesc(userId);
    checkIns.deleteAll(patientCheckIns);
    removed.put("checkIns", patientCheckIns.size());

    var patientSubmissions = submissions.findByPatientId(userId);
    submissions.deleteAll(patientSubmissions);
    removed.put("worksheetSubmissions", patientSubmissions.size());

    var patientGoals = goals.findByPatientIdOrderByCreatedAtDesc(userId);
    goals.deleteAll(patientGoals);
    removed.put("goals", patientGoals.size());

    return removed;
  }
}
