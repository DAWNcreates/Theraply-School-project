package com.theraply.therapists.infra;

import com.theraply.therapists.TherapistsApi;
import com.theraply.therapists.VerificationStatus;
import com.theraply.therapists.application.ReviewService;
import com.theraply.therapists.application.TherapistDirectory;
import com.theraply.therapists.application.TherapistProfileService;
import com.theraply.therapists.domain.SessionType;
import com.theraply.therapists.domain.TherapistProfile;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Serves the therapists module's public API to other modules. */
@Service
class TherapistsApiAdapter implements TherapistsApi {

  private final TherapistProfileRepository profiles;
  private final TherapistDirectory directory;
  private final TherapistProfileService profileService;
  private final ReviewService reviews;
  private final java.time.Clock clock;

  TherapistsApiAdapter(
      TherapistProfileRepository profiles,
      TherapistDirectory directory,
      TherapistProfileService profileService,
      ReviewService reviews,
      java.time.Clock clock) {
    this.profiles = profiles;
    this.directory = directory;
    this.profileService = profileService;
    this.reviews = reviews;
    this.clock = clock;
  }

  @Override
  @Transactional(readOnly = true)
  public Optional<TherapistSummary> find(UUID therapistId) {
    return profiles.findById(therapistId).map(TherapistsApiAdapter::toSummary);
  }

  @Override
  @Transactional(readOnly = true)
  public List<OfferedSession> offeredSessions(UUID therapistId) {
    return profiles
        .findById(therapistId)
        .map(
            profile ->
                profile.getSessionTypes().stream()
                    .map(
                        type ->
                            new OfferedSession(
                                type.getFormat(), type.getDurationMinutes(), type.price()))
                    .toList())
        .orElseGet(List::of);
  }

  @Override
  @Transactional(readOnly = true)
  public List<TherapistSummary> findAllById(List<UUID> therapistIds) {
    return profiles.findAllById(therapistIds).stream()
        .map(TherapistsApiAdapter::toSummary)
        .toList();
  }

  @Override
  @Transactional(readOnly = true)
  public List<TherapistSummary> discoverable() {
    return directory.discoverable().stream().map(TherapistsApiAdapter::toSummary).toList();
  }

  @Override
  @Transactional(readOnly = true)
  public boolean isAvailableForPatients(UUID therapistId) {
    LocalDate today = LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC);
    return profiles
        .findById(therapistId)
        .map(profile -> profile.isDiscoverable(today))
        .orElse(false);
  }

  @Override
  @Transactional
  public void applyVerificationDecision(UUID therapistId, VerificationStatus status, Instant at) {
    profileService.applyVerificationDecision(therapistId, status, at);
  }

  @Override
  @Transactional(readOnly = true)
  public List<ExpiringLicence> licencesExpiringOnOrBefore(LocalDate date) {
    return profiles.findVerifiedWithLicenceExpiringOnOrBefore(date).stream()
        .map(profile -> new ExpiringLicence(profile.getUserId(), profile.getLicenseExpiresAt()))
        .toList();
  }

  @Override
  @Transactional
  public UUID hideReview(UUID reviewId, String reason) {
    return reviews.hide(reviewId, reason).getPatientId();
  }

  private static TherapistSummary toSummary(TherapistProfile profile) {
    return new TherapistSummary(
        profile.getUserId(),
        profile.getDisplayName(),
        profile.getSpecializations(),
        profile.getApproaches(),
        profile.getLanguages(),
        profile.getSessionTypes().stream().map(SessionType::getFormat).collect(Collectors.toSet()),
        profile.getGender(),
        profile.getYearsExperience(),
        profile.isAcceptingNewPatients(),
        profile.getMaxActivePatients(),
        profile.getVerificationStatus(),
        profile.cheapestSessionType().map(SessionType::getPriceMinor).orElse(null),
        profile.cheapestSessionType().map(SessionType::getCurrency).orElse(null),
        profile.getBio());
  }
}
