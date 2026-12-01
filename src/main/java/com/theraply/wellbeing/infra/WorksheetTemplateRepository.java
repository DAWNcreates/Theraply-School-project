package com.theraply.wellbeing.infra;

import com.theraply.wellbeing.domain.WorksheetTemplate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WorksheetTemplateRepository extends JpaRepository<WorksheetTemplate, UUID> {

  List<WorksheetTemplate> findByStatusAndLanguage(WorksheetTemplate.Status status, String language);

  Optional<WorksheetTemplate> findByCodeAndVersionAndLanguage(
      String code, int version, String language);
}
