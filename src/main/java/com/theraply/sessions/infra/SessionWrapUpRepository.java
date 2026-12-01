package com.theraply.sessions.infra;

import com.theraply.sessions.domain.SessionWrapUp;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface SessionWrapUpRepository extends JpaRepository<SessionWrapUp, UUID> {

  /** What the therapist dashboard shows as still to do (section 5.8). */
  @Query(
      """
      select w from SessionWrapUp w
       where w.therapistId = :therapistId and w.completedAt is null
      """)
  List<SessionWrapUp> findOutstanding(@Param("therapistId") UUID therapistId);
}
