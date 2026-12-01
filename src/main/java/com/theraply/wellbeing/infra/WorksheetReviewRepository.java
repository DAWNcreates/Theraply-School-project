package com.theraply.wellbeing.infra;

import com.theraply.wellbeing.domain.WorksheetReview;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WorksheetReviewRepository extends JpaRepository<WorksheetReview, UUID> {}
