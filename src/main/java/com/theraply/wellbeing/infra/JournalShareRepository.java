package com.theraply.wellbeing.infra;

import com.theraply.wellbeing.domain.JournalShare;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface JournalShareRepository extends JpaRepository<JournalShare, JournalShare.Id> {

  List<JournalShare> findByIdEntryId(UUID entryId);

  void deleteByIdEntryId(UUID entryId);

  /** Every share of every entry this patient wrote. Keyed on the owner in the query itself. */
  @Query(
      """
      select s from JournalShare s
       where exists (select 1 from JournalEntry e
                      where e.id = s.id.entryId and e.patientId = :patientId)
       order by s.sharedAt desc
      """)
  List<JournalShare> findByPatient(@Param("patientId") UUID patientId);
}
