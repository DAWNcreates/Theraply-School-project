package com.theraply.wellbeing.infra;

import com.theraply.wellbeing.domain.Goal;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface GoalRepository extends JpaRepository<Goal, UUID> {

  List<Goal> findByPatientIdOrderByCreatedAtDesc(UUID patientId);
}
