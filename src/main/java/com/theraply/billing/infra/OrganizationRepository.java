package com.theraply.billing.infra;

import com.theraply.billing.domain.BillingEntities;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface OrganizationRepository extends JpaRepository<BillingEntities.Organization, UUID> {}
