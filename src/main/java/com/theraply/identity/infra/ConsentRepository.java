package com.theraply.identity.infra;

import com.theraply.identity.ConsentType;
import com.theraply.identity.domain.Consent;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ConsentRepository extends JpaRepository<Consent, UUID> {

  Optional<Consent> findByUserIdAndTypeAndWithdrawnAtIsNull(UUID userId, ConsentType type);

  List<Consent> findByUserIdOrderByGrantedAtDesc(UUID userId);

  boolean existsByUserIdAndTypeAndWithdrawnAtIsNull(UUID userId, ConsentType type);
}
