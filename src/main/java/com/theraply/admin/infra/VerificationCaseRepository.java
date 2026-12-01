package com.theraply.admin.infra;

import com.theraply.admin.domain.VerificationCase;
import com.theraply.therapists.VerificationStatus;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface VerificationCaseRepository extends JpaRepository<VerificationCase, UUID> {

  Page<VerificationCase> findByStatus(VerificationStatus status, Pageable pageable);

  Page<VerificationCase> findByStatusAndTherapistId(
      VerificationStatus status, UUID therapistId, Pageable pageable);

  @Query(
      """
      select c from VerificationCase c
       where c.therapistId = :therapistId
         and c.status in (com.theraply.therapists.VerificationStatus.PENDING,
                          com.theraply.therapists.VerificationStatus.IN_REVIEW)
      """)
  Optional<VerificationCase> findOpenCase(@Param("therapistId") UUID therapistId);

  List<VerificationCase> findByTherapistIdOrderBySubmittedAtDesc(UUID therapistId);

  @Query(
      """
      select c from VerificationCase c
       where c.status = com.theraply.therapists.VerificationStatus.VERIFIED
         and c.therapistId = :therapistId
      """)
  Optional<VerificationCase> findVerifiedCase(@Param("therapistId") UUID therapistId);
}
