package com.theraply.scheduling.infra;

import com.theraply.scheduling.domain.CalendarFeedToken;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CalendarFeedTokenRepository extends JpaRepository<CalendarFeedToken, UUID> {

  Optional<CalendarFeedToken> findByTokenHash(String tokenHash);

  List<CalendarFeedToken> findByUserId(UUID userId);
}
