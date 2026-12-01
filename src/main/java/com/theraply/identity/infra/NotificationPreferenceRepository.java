package com.theraply.identity.infra;

import com.theraply.identity.NotificationChannel;
import com.theraply.identity.domain.NotificationPreference;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface NotificationPreferenceRepository
    extends JpaRepository<NotificationPreference, UUID> {

  List<NotificationPreference> findByUserId(UUID userId);

  Optional<NotificationPreference> findByUserIdAndTypeAndChannel(
      UUID userId, String type, NotificationChannel channel);
}
