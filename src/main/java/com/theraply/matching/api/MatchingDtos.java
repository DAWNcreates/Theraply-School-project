package com.theraply.matching.api;

import com.theraply.care.SharingScope;
import com.theraply.matching.ChangeRequestStatus;
import com.theraply.matching.MatchFactor;
import com.theraply.shared.vocabulary.Vocabularies.Approach;
import com.theraply.shared.vocabulary.Vocabularies.Concern;
import com.theraply.shared.vocabulary.Vocabularies.Gender;
import com.theraply.shared.vocabulary.Vocabularies.PreferenceStrength;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Request and response bodies for matching and therapist change requests. */
final class MatchingDtos {

  private MatchingDtos() {}

  @Schema(
      description =
          "Overrides for a single run. Every field is optional; anything omitted uses the answer "
              + "stored in the patient's profile. Nothing here changes the stored profile.")
  record RunRequest(
      Set<Concern> concerns,
      Set<Approach> preferredApproaches,
      Set<SessionFormat> preferredFormats,
      @Size(max = 5) Set<@Size(max = 35) String> preferredLanguages,
      PreferenceStrength languageStrength,
      Gender preferredTherapistGender,
      PreferenceStrength genderStrength,
      @Schema(description = "Most the patient wants to pay per session, in minor units.")
          @PositiveOrZero
          Long budgetMinor) {}

  @Schema(description = "How much one factor contributed, after inapplicable factors were removed.")
  record FactorResponse(double weight, double score) {}

  @Schema(description = "One recommended therapist, with the reasoning behind the suggestion.")
  record RecommendationResponse(
      UUID therapistId,
      String displayName,
      int rank,
      double score,
      Set<Concern> specializations,
      Set<Approach> approaches,
      Set<String> languages,
      Set<SessionFormat> sessionFormats,
      Gender gender,
      Integer yearsExperience,
      Long lowestPriceMinor,
      String currency,
      Map<MatchFactor, FactorResponse> factors,
      @Schema(description = "Why this therapist was suggested, in the caller's language.")
          List<String> reasons) {}

  @Schema(
      description =
          "A matching run. Recommendations only: the patient decides, and the disclaimer says so.")
  record RunResponse(
      UUID runId,
      String algorithmVersion,
      Instant createdAt,
      List<RecommendationResponse> recommendations,
      String disclaimer) {}

  @Schema(
      description =
          "Ask to change therapist. The reason is private to the patient: no therapist, present "
              + "or future, ever sees it.")
  record ChangeRequestRequest(@Size(max = 2000) String reason, RunRequest preferences) {}

  @Schema(description = "Choose the new therapist and the scopes for the new relationship.")
  record SelectTherapistRequest(@NotNull UUID therapistId, Set<SharingScope> scopes) {}

  @Schema(description = "A change request as the patient sees it.")
  record ChangeRequestResponse(
      UUID requestId,
      ChangeRequestStatus status,
      UUID matchRunId,
      UUID newRelationshipId,
      Instant createdAt,
      Instant resolvedAt,
      @Schema(description = "The patient's own words, returned only to the patient who wrote them.")
          String reason) {}

  @Schema(description = "A change request together with the recommendations it produced.")
  record ChangeRequestWithRunResponse(ChangeRequestResponse request, RunResponse run) {}
}
