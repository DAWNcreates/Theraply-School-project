package com.theraply.admin.infra;

import com.theraply.admin.domain.ModerationReport;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ModerationReportRepository extends JpaRepository<ModerationReport, UUID> {}
