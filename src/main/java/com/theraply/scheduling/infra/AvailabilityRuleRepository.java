package com.theraply.scheduling.infra;

import com.theraply.scheduling.domain.AvailabilityRule;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AvailabilityRuleRepository extends JpaRepository<AvailabilityRule, UUID> {

  List<AvailabilityRule> findByTherapistIdOrderByDayOfWeekAscStartLocalTimeAsc(UUID therapistId);

  void deleteByTherapistId(UUID therapistId);
}
