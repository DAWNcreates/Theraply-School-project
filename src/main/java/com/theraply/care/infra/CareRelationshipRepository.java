package com.theraply.care.infra;

import com.theraply.care.RelationshipStatus;
import com.theraply.care.domain.CareRelationship;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CareRelationshipRepository extends JpaRepository<CareRelationship, UUID> {

  @Query(
      """
      select r from CareRelationship r
       where r.patientId = :patientId
         and r.status = com.theraply.care.RelationshipStatus.ACTIVE
      """)
  Optional<CareRelationship> findActiveByPatient(@Param("patientId") UUID patientId);

  @Query(
      """
      select r from CareRelationship r
       where r.patientId = :patientId
         and r.therapistId = :therapistId
         and r.status = com.theraply.care.RelationshipStatus.ACTIVE
      """)
  Optional<CareRelationship> findActiveBetween(
      @Param("patientId") UUID patientId, @Param("therapistId") UUID therapistId);

  List<CareRelationship> findByTherapistIdAndStatusOrderByStartedAtDesc(
      UUID therapistId, RelationshipStatus status);

  List<CareRelationship> findByPatientIdOrderByStartedAtDesc(UUID patientId);

  int countByTherapistIdAndStatus(UUID therapistId, RelationshipStatus status);
}
