package com.theraply.matching.infra;

import com.theraply.matching.domain.TherapistChangeRequest;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ChangeRequestRepository extends JpaRepository<TherapistChangeRequest, UUID> {

  @Query(
      """
      select r from TherapistChangeRequest r
       where r.patientId = :patientId
         and r.status = com.theraply.matching.ChangeRequestStatus.OPEN
      """)
  Optional<TherapistChangeRequest> findOpenByPatient(@Param("patientId") UUID patientId);

  List<TherapistChangeRequest> findByPatientIdOrderByCreatedAtDesc(UUID patientId);
}
