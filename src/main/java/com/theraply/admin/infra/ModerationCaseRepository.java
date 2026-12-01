package com.theraply.admin.infra;

import com.theraply.admin.domain.ModerationCase;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ModerationCaseRepository extends JpaRepository<ModerationCase, UUID> {

  Page<ModerationCase> findByStatusOrderByCreatedAtAsc(
      ModerationCase.Status status, Pageable pageable);
}
