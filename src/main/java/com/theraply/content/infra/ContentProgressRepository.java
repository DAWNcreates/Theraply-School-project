package com.theraply.content.infra;

import com.theraply.content.domain.ContentProgress;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ContentProgressRepository
    extends JpaRepository<ContentProgress, ContentProgress.Id> {

  List<ContentProgress> findByIdUserId(UUID userId);
}
