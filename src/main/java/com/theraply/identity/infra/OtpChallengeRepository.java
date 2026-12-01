package com.theraply.identity.infra;

import com.theraply.identity.domain.OtpChallenge;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface OtpChallengeRepository extends JpaRepository<OtpChallenge, UUID> {

  Optional<OtpChallenge> findFirstByUserIdAndPurposeOrderByCreatedAtDesc(
      UUID userId, OtpChallenge.Purpose purpose);
}
