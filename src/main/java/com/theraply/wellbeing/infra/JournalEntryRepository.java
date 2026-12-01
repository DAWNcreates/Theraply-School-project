package com.theraply.wellbeing.infra;

import com.theraply.wellbeing.domain.JournalEntry;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface JournalEntryRepository extends JpaRepository<JournalEntry, UUID> {

  List<JournalEntry> findByPatientIdOrderByCreatedAtDesc(UUID patientId);

  /**
   * The entries a therapist may see: only those explicitly shared with them (N3). A join, not a
   * filter applied afterwards, so an unshared entry never leaves the database.
   */
  @Query(
      """
      select e from JournalEntry e
       where e.patientId = :patientId
         and exists (select 1 from JournalShare s
                      where s.id.entryId = e.id and s.id.therapistId = :therapistId)
       order by e.createdAt desc
      """)
  List<JournalEntry> findSharedWith(
      @Param("patientId") UUID patientId, @Param("therapistId") UUID therapistId);
}
