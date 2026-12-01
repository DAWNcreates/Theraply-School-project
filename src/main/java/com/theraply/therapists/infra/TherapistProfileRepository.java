package com.theraply.therapists.infra;

import com.theraply.therapists.VerificationStatus;
import com.theraply.therapists.domain.TherapistProfile;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface TherapistProfileRepository extends JpaRepository<TherapistProfile, UUID> {

  List<TherapistProfile> findByVerificationStatus(VerificationStatus status);

  /** Verified therapists whose licence runs out on or before the given date. */
  @Query(
      """
      select p from TherapistProfile p
       where p.verificationStatus = com.theraply.therapists.VerificationStatus.VERIFIED
         and p.licenseExpiresAt is not null
         and p.licenseExpiresAt <= :date
      """)
  List<TherapistProfile> findVerifiedWithLicenceExpiringOnOrBefore(@Param("date") LocalDate date);

  /**
   * Everyone a patient may be shown. The licence-expiry check stays in Java so "expired" means the
   * same thing here and in {@code TherapistProfile#isDiscoverable}.
   */
  @Query(
      """
      select p from TherapistProfile p
       where p.verificationStatus = com.theraply.therapists.VerificationStatus.VERIFIED
         and p.acceptingNewPatients = true
      """)
  List<TherapistProfile> findVerifiedAndAccepting();
}
