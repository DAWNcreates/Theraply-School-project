package com.theraply.wellbeing.infra;

import com.theraply.wellbeing.domain.GoalReview;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface GoalReviewRepository extends JpaRepository<GoalReview, UUID> {

  List<GoalReview> findByGoalIdOrderByCreatedAtDesc(UUID goalId);
}
