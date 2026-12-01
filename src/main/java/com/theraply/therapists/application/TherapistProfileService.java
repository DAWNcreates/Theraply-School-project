package com.theraply.therapists.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.shared.error.NotFoundException;
import com.theraply.shared.money.Money;
import com.theraply.shared.vocabulary.Vocabularies.Approach;
import com.theraply.shared.vocabulary.Vocabularies.Concern;
import com.theraply.shared.vocabulary.Vocabularies.Gender;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import com.theraply.therapists.CredentialsChanged;
import com.theraply.therapists.VerificationStatus;
import com.theraply.therapists.domain.SessionType;
import com.theraply.therapists.domain.TherapistCredential;
import com.theraply.therapists.domain.TherapistProfile;
import com.theraply.therapists.infra.TherapistProfileRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** A therapist's own profile (section 5.3). */
@Service
public class TherapistProfileService {

  public record PresentationUpdate(
      String displayName,
      String bio,
      String photoRef,
      Integer yearsExperience,
      Gender gender,
      Set<Concern> specializations,
      Set<Approach> approaches,
      Set<String> languages,
      Set<String> clientPopulations) {}

  public record CredentialInput(String title, String institution, Integer year) {}

  public record CredentialsUpdate(
      String licenseNumber,
      String licenseAuthority,
      LocalDate licenseExpiresAt,
      List<CredentialInput> credentials) {

    /** The licence number identifies a professional: keep it out of logs. */
    @Override
    public String toString() {
      return "CredentialsUpdate[credentials="
          + (credentials == null ? 0 : credentials.size())
          + "]";
    }
  }

  public record SessionTypeInput(
      SessionFormat format, int durationMinutes, long priceMinor, String currency) {}

  private final TherapistProfileRepository profiles;
  private final ApplicationEventPublisher events;
  private final AuditService audit;
  private final Clock clock;

  TherapistProfileService(
      TherapistProfileRepository profiles,
      ApplicationEventPublisher events,
      AuditService audit,
      Clock clock) {
    this.profiles = profiles;
    this.events = events;
    this.audit = audit;
    this.clock = clock;
  }

  /** The profile, created on first access so a newly registered therapist can start filling it. */
  @Transactional
  public TherapistProfile profileOf(UUID therapistId, String fallbackDisplayName) {
    return profiles
        .findById(therapistId)
        .orElseGet(
            () ->
                profiles.save(
                    new TherapistProfile(therapistId, fallbackDisplayName, clock.instant())));
  }

  @Transactional(readOnly = true)
  public TherapistProfile require(UUID therapistId) {
    return profiles.findById(therapistId).orElseThrow(NotFoundException::new);
  }

  /**
   * A therapist a patient is allowed to see. Anything else is a 404, never a 403 (no enumeration).
   */
  @Transactional(readOnly = true)
  public TherapistProfile requireDiscoverable(UUID therapistId) {
    LocalDate today = LocalDate.ofInstant(clock.instant(), java.time.ZoneOffset.UTC);
    return profiles
        .findById(therapistId)
        .filter(profile -> profile.isDiscoverable(today))
        .orElseThrow(NotFoundException::new);
  }

  @Transactional
  public TherapistProfile updatePresentation(UUID therapistId, PresentationUpdate update) {
    TherapistProfile profile = profileOf(therapistId, update.displayName());
    profile.updatePresentation(
        update.displayName(),
        update.bio(),
        update.photoRef(),
        update.yearsExperience(),
        update.gender(),
        orEmpty(update.specializations()),
        orEmpty(update.approaches()),
        orEmpty(update.languages()),
        orEmpty(update.clientPopulations()),
        clock.instant());
    return profile;
  }

  /**
   * Updates licence and credentials. A real change to a verified profile sends it back to PENDING
   * and publishes {@link CredentialsChanged} so the admin module opens a fresh verification case.
   */
  @Transactional
  public TherapistProfile updateCredentials(UUID therapistId, CredentialsUpdate update) {
    Instant now = clock.instant();
    TherapistProfile profile = require(therapistId);
    VerificationStatus before = profile.getVerificationStatus();

    List<TherapistCredential> credentials =
        (update.credentials() == null ? List.<CredentialInput>of() : update.credentials())
            .stream()
                .map(
                    input ->
                        new TherapistCredential(
                            input.title(), input.institution(), input.year(), now))
                .toList();

    boolean changed =
        profile.updateCredentials(
            update.licenseNumber(),
            update.licenseAuthority(),
            update.licenseExpiresAt(),
            credentials,
            now);

    if (changed) {
      audit.record(
          new AuditEntry(
              "THERAPIST_CREDENTIALS_UPDATED",
              "THERAPIST_PROFILE",
              therapistId.toString(),
              null,
              AuditOutcome.SUCCESS));
      events.publishEvent(
          new CredentialsChanged(
              therapistId, before == VerificationStatus.VERIFIED, update.licenseExpiresAt(), now));
    }
    return profile;
  }

  @Transactional
  public TherapistProfile replaceSessionTypes(UUID therapistId, List<SessionTypeInput> inputs) {
    TherapistProfile profile = require(therapistId);
    profile.replaceSessionTypes(
        inputs.stream()
            .map(
                input ->
                    new SessionType(
                        input.format(),
                        input.durationMinutes(),
                        Money.of(input.priceMinor(), input.currency())))
            .toList(),
        clock.instant());
    return profile;
  }

  @Transactional
  public TherapistProfile setAvailabilityForNewPatients(
      UUID therapistId, boolean accepting, Integer maxActivePatients) {
    TherapistProfile profile = require(therapistId);
    profile.setAcceptingNewPatients(accepting, maxActivePatients, clock.instant());
    return profile;
  }

  /** Applies an admin decision; called through the module's public API. */
  @Transactional
  public void applyVerificationDecision(UUID therapistId, VerificationStatus status, Instant at) {
    TherapistProfile profile = require(therapistId);
    profile.applyVerification(status, at);
    audit.record(
        new AuditEntry(
            "THERAPIST_VERIFICATION_" + status.name(),
            "THERAPIST_PROFILE",
            therapistId.toString(),
            null,
            AuditOutcome.SUCCESS));
  }

  private static <T> Set<T> orEmpty(Set<T> values) {
    return values == null ? Set.of() : values;
  }
}
