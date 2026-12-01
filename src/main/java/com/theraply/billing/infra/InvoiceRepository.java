package com.theraply.billing.infra;

import com.theraply.billing.domain.BillingEntities;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface InvoiceRepository extends JpaRepository<BillingEntities.Invoice, UUID> {

  List<BillingEntities.Invoice> findByPayerIdOrderByIssuedAtDesc(UUID payerId);
}
