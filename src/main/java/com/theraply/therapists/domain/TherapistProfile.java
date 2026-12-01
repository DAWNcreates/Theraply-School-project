package com.theraply.therapists.domain;

import com.theraply.shared.vocabulary.Vocabularies.Approach;
import com.theraply.shared.vocabulary.Vocabularies.Concern;
import com.theraply.shared.vocabulary.Vocabularies.Gender;
import com.theraply.therapists.VerificationStatus;
import jakarta.persistence.CascadeType;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * A therapist's public profile plus the licence data verification works from.
 *
 * <p>The licence number is professional, not patient, data, so it is not encrypted, but it is never
 * exposed on patient-facing endpoints. Editing credentials or the licence sends the profile back to
 * PENDING, so a verified badge can never outlive the evidence for it (section 5.3).
 */
@Entity
@Table(name = "therapist_profile")
public class TherapistProfile {

  @Id
  @Column(name = "user_id")
  private UUID userId;

  @Column(name = "display_name", nullable = false)
  private String displayName;

  @Column(name = "photo_ref")
  private String photoRef;

  @Column private String bio;

  @Column(name = "license_number")
  private String licenseNumber;

  @Column(name = "license_authority")
  private String licenseAuthority;

  @Column(name = "license_expires_at")
  private LocalDate licenseExpiresAt;

  @Column(name = "years_experience")
  private Integer yearsExperience;

  @Enumerated(EnumType.STRING)
  @Column
  private Gender gender;

  @Column(name = "accepting_new_patients", nullable = false)
  private boolean acceptingNewPatients = true;

  @Column(name = "max_active_patients")
  private Integer maxActivePatients;

  @Column(name = "aggregate_rating")
  private BigDecimal aggregateRating;

  @Column(name = "review_count", nullable = false)
  private int reviewCount;

  @Enumerated(EnumType.STRING)
  @Column(name = "verification_status", nullable = false)
  private VerificationStatus verificationStatus = VerificationStatus.PENDING;

  @ElementCollection(fetch = FetchType.EAGER)
  @CollectionTable(
      name = "therapist_profile_specialization",
      joinColumns = @JoinColumn(name = "profile_id"))
  @Column(name = "specialization")
  @Enumerated(EnumType.STRING)
  private Set<Concern> specializations = new LinkedHashSet<>();

  @ElementCollection(fetch = FetchType.EAGER)
  @CollectionTable(
      name = "therapist_profile_approach",
      joinColumns = @JoinColumn(name = "profile_id"))
  @Column(name = "approach")
  @Enumerated(EnumType.STRING)
  private Set<Approach> approaches = new LinkedHashSet<>();

  @ElementCollection(fetch = FetchType.EAGER)
  @CollectionTable(
      name = "therapist_profile_language",
      joinColumns = @JoinColumn(name = "profile_id"))
  @Column(name = "language")
  private Set<String> languages = new LinkedHashSet<>();

  @ElementCollection(fetch = FetchType.EAGER)
  @CollectionTable(
      name = "therapist_profile_population",
      joinColumns = @JoinColumn(name = "profile_id"))
  @Column(name = "population")
  private Set<String> clientPopulations = new LinkedHashSet<>();

  @OneToMany(cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.EAGER)
  @JoinColumn(name = "profile_id", nullable = false)
  private List<TherapistCredential> credentials = new ArrayList<>();

  @OneToMany(cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.EAGER)
  @JoinColumn(name = "profile_id", nullable = false)
  @OrderBy("durationMinutes asc")
  private List<SessionType> sessionTypes = new ArrayList<>();

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected TherapistProfile() {}

  public TherapistProfile(UUID userId, String displayName, Instant now) {
    this.userId = userId;
    this.displayName = displayName;
    this.createdAt = now;
    this.updatedAt = now;
  }

  // --- editing ---

  /**
   * Updates the presentation part of the profile: nothing here affects verification, so the status
   * is untouched.
   */
  public void updatePresentation(
      String displayName,
      String bio,
      String photoRef,
      Integer yearsExperience,
      Gender gender,
      Set<Concern> specializations,
      Set<Approach> approaches,
      Set<String> languages,
      Set<String> clientPopulations,
      Instant now) {
    this.displayName = displayName;
    this.bio = bio;
    this.photoRef = photoRef;
    this.yearsExperience = yearsExperience;
    this.gender = gender;
    this.specializations = new LinkedHashSet<>(specializations);
    this.approaches = new LinkedHashSet<>(approaches);
    this.languages = new LinkedHashSet<>(languages);
    this.clientPopulations = new LinkedHashSet<>(clientPopulations);
    touch(now);
  }

  /**
   * Updates licence details and credentials.
   *
   * @return true when the change invalidated an existing verification, so the caller must reopen a
   *     verification case
   */
  public boolean updateCredentials(
      String licenseNumber,
      String licenseAuthority,
      LocalDate licenseExpiresAt,
      List<TherapistCredential> credentials,
      Instant now) {
    boolean changed =
        !java.util.Objects.equals(this.licenseNumber, licenseNumber)
            || !java.util.Objects.equals(this.licenseAuthority, licenseAuthority)
            || !java.util.Objects.equals(this.licenseExpiresAt, licenseExpiresAt)
            || credentialsDiffer(credentials);

    this.licenseNumber = licenseNumber;
    this.licenseAuthority = licenseAuthority;
    this.licenseExpiresAt = licenseExpiresAt;
    this.credentials.clear();
    this.credentials.addAll(credentials);
    touch(now);

    if (changed && verificationStatus == VerificationStatus.VERIFIED) {
      // A verified badge must never outlive the evidence behind it.
      verificationStatus = VerificationStatus.PENDING;
      return true;
    }
    return changed;
  }

  public void replaceSessionTypes(List<SessionType> sessionTypes, Instant now) {
    this.sessionTypes.clear();
    this.sessionTypes.addAll(sessionTypes);
    touch(now);
  }

  public void setAcceptingNewPatients(boolean accepting, Integer maxActivePatients, Instant now) {
    this.acceptingNewPatients = accepting;
    this.maxActivePatients = maxActivePatients;
    touch(now);
  }

  // --- verification ---

  /**
   * Applies a verification decision.
   *
   * @throws IllegalStateException when the transition is not in the table
   */
  public void applyVerification(VerificationStatus target, Instant now) {
    if (verificationStatus == target) {
      return;
    }
    if (!verificationStatus.canTransitionTo(target)) {
      throw new IllegalStateException(
          "Cannot move verification from " + verificationStatus + " to " + target);
    }
    this.verificationStatus = target;
    touch(now);
  }

  /** Whether the licence has run out as at {@code today}. A missing date counts as expired. */
  public boolean hasExpiredLicence(LocalDate today) {
    return licenseExpiresAt == null || licenseExpiresAt.isBefore(today);
  }

  /** Discoverable means verified, accepting patients and holding a current licence. */
  public boolean isDiscoverable(LocalDate today) {
    return verificationStatus.allowsDiscovery()
        && acceptingNewPatients
        && !hasExpiredLicence(today);
  }

  public void recordReviewStatistics(BigDecimal aggregateRating, int reviewCount, Instant now) {
    this.aggregateRating = aggregateRating;
    this.reviewCount = reviewCount;
    touch(now);
  }

  /** The cheapest session on offer, used for the price-fit factor in matching. */
  public java.util.Optional<SessionType> cheapestSessionType() {
    return sessionTypes.stream()
        .min(java.util.Comparator.comparingLong(SessionType::getPriceMinor));
  }

  private boolean credentialsDiffer(List<TherapistCredential> incoming) {
    if (incoming.size() != credentials.size()) {
      return true;
    }
    return !credentials.stream()
        .map(TherapistCredential::signature)
        .toList()
        .containsAll(incoming.stream().map(TherapistCredential::signature).toList());
  }

  private void touch(Instant now) {
    this.updatedAt = now;
  }

  // --- accessors ---

  public UUID getUserId() {
    return userId;
  }

  public String getDisplayName() {
    return displayName;
  }

  public String getPhotoRef() {
    return photoRef;
  }

  public String getBio() {
    return bio;
  }

  public String getLicenseNumber() {
    return licenseNumber;
  }

  public String getLicenseAuthority() {
    return licenseAuthority;
  }

  public LocalDate getLicenseExpiresAt() {
    return licenseExpiresAt;
  }

  public Integer getYearsExperience() {
    return yearsExperience;
  }

  public Gender getGender() {
    return gender;
  }

  public boolean isAcceptingNewPatients() {
    return acceptingNewPatients;
  }

  public Integer getMaxActivePatients() {
    return maxActivePatients;
  }

  public BigDecimal getAggregateRating() {
    return aggregateRating;
  }

  public int getReviewCount() {
    return reviewCount;
  }

  public VerificationStatus getVerificationStatus() {
    return verificationStatus;
  }

  public Set<Concern> getSpecializations() {
    return Set.copyOf(specializations);
  }

  public Set<Approach> getApproaches() {
    return Set.copyOf(approaches);
  }

  public Set<String> getLanguages() {
    return Set.copyOf(languages);
  }

  public Set<String> getClientPopulations() {
    return Set.copyOf(clientPopulations);
  }

  public List<TherapistCredential> getCredentials() {
    return List.copyOf(credentials);
  }

  public List<SessionType> getSessionTypes() {
    return List.copyOf(sessionTypes);
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
