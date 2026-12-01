package com.theraply.care.infra;

import com.theraply.shared.privacy.PersonalDataContributor;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Who the person has been in care with, and what they shared (N12).
 *
 * <p>Nothing is erased here. A care relationship is a fact about two people, and the record that a
 * therapist saw a patient between two dates belongs to the therapist's professional record as much
 * as to the patient. Ending relationships is what erasure does elsewhere; removing the history that
 * they existed is a retention question — docs/OPEN_QUESTIONS.md #6, #7.
 */
@Component
class CarePersonalData implements PersonalDataContributor {

  private final CareRelationshipRepository relationships;

  CarePersonalData(CareRelationshipRepository relationships) {
    this.relationships = relationships;
  }

  @Override
  public String sectionName() {
    return "care";
  }

  @Override
  @Transactional(readOnly = true)
  public List<Map<String, Object>> export(UUID userId) {
    List<Map<String, Object>> rows = new ArrayList<>();
    for (var relationship : relationships.findByPatientIdOrderByStartedAtDesc(userId)) {
      Map<String, Object> row = new LinkedHashMap<>();
      row.put("type", "careRelationship");
      row.put("therapistId", relationship.getTherapistId());
      row.put("status", relationship.getStatus());
      row.put("startedAt", relationship.getStartedAt());
      row.put("endedAt", relationship.getEndedAt());
      row.put("endReasonCode", relationship.getEndReasonCode());
      rows.add(row);
    }
    return rows;
  }
}
