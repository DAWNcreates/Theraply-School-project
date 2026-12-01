package com.theraply.admin.infra;

import com.theraply.admin.domain.ModerationCaseEvent;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ModerationCaseEventRepository extends JpaRepository<ModerationCaseEvent, UUID> {

  List<ModerationCaseEvent> findByCaseIdOrderByCreatedAtAsc(UUID caseId);
}
