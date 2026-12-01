package com.theraply.wellbeing.infra;

import com.theraply.wellbeing.domain.GoalActivity;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface GoalActivityRepository extends JpaRepository<GoalActivity, UUID> {

  List<GoalActivity> findByGoalIdOrderByCreatedAtAsc(UUID goalId);
}
