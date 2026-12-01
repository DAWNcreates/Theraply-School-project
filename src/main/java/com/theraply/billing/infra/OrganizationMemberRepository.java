package com.theraply.billing.infra;

import com.theraply.billing.domain.BillingEntities;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface OrganizationMemberRepository
    extends JpaRepository<
        BillingEntities.OrganizationMember, BillingEntities.OrganizationMember.Id> {

  List<BillingEntities.OrganizationMember> findByIdUserId(UUID userId);
}
