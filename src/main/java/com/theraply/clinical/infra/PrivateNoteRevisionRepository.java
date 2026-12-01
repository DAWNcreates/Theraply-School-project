package com.theraply.clinical.infra;

import com.theraply.clinical.domain.PrivateNoteRevision;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PrivateNoteRevisionRepository extends JpaRepository<PrivateNoteRevision, UUID> {

  List<PrivateNoteRevision> findByNoteIdOrderByRevisionDesc(UUID noteId);
}
