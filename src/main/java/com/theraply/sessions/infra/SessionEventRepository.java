package com.theraply.sessions.infra;

import com.theraply.sessions.domain.SessionEvent;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SessionEventRepository extends JpaRepository<SessionEvent, UUID> {

  List<SessionEvent> findBySessionIdOrderByOccurredAtAsc(UUID sessionId);

  boolean existsBySessionIdAndUserIdAndKind(UUID sessionId, UUID userId, SessionEvent.Kind kind);
}
