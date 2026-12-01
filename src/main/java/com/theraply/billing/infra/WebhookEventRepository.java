package com.theraply.billing.infra;

import com.theraply.billing.domain.BillingEntities;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WebhookEventRepository extends JpaRepository<BillingEntities.WebhookEvent, UUID> {

  Optional<BillingEntities.WebhookEvent> findByProviderAndEventId(String provider, String eventId);
}
