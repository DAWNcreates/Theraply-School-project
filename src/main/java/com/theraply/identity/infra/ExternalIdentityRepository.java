package com.theraply.identity.infra;

import com.theraply.identity.domain.ExternalIdentity;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ExternalIdentityRepository extends JpaRepository<ExternalIdentity, UUID> {

  /** Every linked sign-in for one account, for erasure (N12). */
  List<ExternalIdentity> findByUserId(UUID userId);

  Optional<ExternalIdentity> findByProviderAndSubject(
      ExternalIdentity.Provider provider, String subject);
}
