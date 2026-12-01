package com.theraply.clinical.infra;

import com.theraply.clinical.domain.PrivateNote;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/**
 * N2: every method here takes the author's id as part of the lookup, never as a filter applied
 * afterwards. There is deliberately no {@code findById(UUID)} in use and no finder keyed on the
 * patient alone — a query that could return another therapist's notes does not exist to be called
 * by mistake.
 */
public interface PrivateNoteRepository extends JpaRepository<PrivateNote, UUID> {

  @Query(
      """
      select n from PrivateNote n
       where n.id = :noteId and n.therapistId = :therapistId
      """)
  Optional<PrivateNote> findOwnNote(
      @Param("noteId") UUID noteId, @Param("therapistId") UUID therapistId);

  @Query(
      """
      select n from PrivateNote n
       where n.therapistId = :therapistId and n.patientId = :patientId
       order by n.createdAt desc
      """)
  List<PrivateNote> findOwnNotesAbout(
      @Param("therapistId") UUID therapistId, @Param("patientId") UUID patientId);

  @Query(
      """
      select n from PrivateNote n
       where n.therapistId = :therapistId and n.sessionId = :sessionId
      """)
  List<PrivateNote> findOwnNotesForSession(
      @Param("therapistId") UUID therapistId, @Param("sessionId") UUID sessionId);
}
