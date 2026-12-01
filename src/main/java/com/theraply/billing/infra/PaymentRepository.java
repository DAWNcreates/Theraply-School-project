package com.theraply.billing.infra;

import com.theraply.billing.domain.Payment;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PaymentRepository extends JpaRepository<Payment, UUID> {

  Optional<Payment> findByIdempotencyKey(String idempotencyKey);

  Optional<Payment> findByProviderRef(String providerRef);

  List<Payment> findByPayerIdOrderByCreatedAtDesc(UUID payerId);
}
