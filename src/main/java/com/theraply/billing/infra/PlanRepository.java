package com.theraply.billing.infra;

import com.theraply.billing.domain.Plan;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PlanRepository extends JpaRepository<Plan, UUID> {

  List<Plan> findByActiveTrue();

  Optional<Plan> findByCode(String code);
}
