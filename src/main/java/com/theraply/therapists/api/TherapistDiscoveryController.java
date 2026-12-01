package com.theraply.therapists.api;

import com.theraply.shared.vocabulary.Vocabularies.Approach;
import com.theraply.shared.vocabulary.Vocabularies.Concern;
import com.theraply.shared.vocabulary.Vocabularies.Gender;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import com.theraply.therapists.api.TherapistDtos.PublicProfileResponse;
import com.theraply.therapists.application.TherapistDirectory;
import com.theraply.therapists.application.TherapistProfileService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Patient-facing therapist discovery. Authenticated, but open to any role: the data here is the
 * therapist's own public profile and contains nothing patient-specific.
 *
 * <p>Unverified, suspended, expired and non-accepting therapists are invisible, and asking for one
 * by id gives 404 rather than 403, so the endpoint cannot be used to enumerate them.
 */
@RestController
@RequestMapping("/api/v1/therapists")
@PreAuthorize("isAuthenticated()")
@Validated
@Tag(name = "Therapist discovery")
class TherapistDiscoveryController {

  record PageResponse<T>(List<T> content, int page, int size, long totalElements, int totalPages) {

    static <T> PageResponse<T> of(Page<T> page) {
      return new PageResponse<>(
          page.getContent(),
          page.getNumber(),
          page.getSize(),
          page.getTotalElements(),
          page.getTotalPages());
    }
  }

  private final TherapistDirectory directory;
  private final TherapistProfileService profiles;

  TherapistDiscoveryController(TherapistDirectory directory, TherapistProfileService profiles) {
    this.directory = directory;
    this.profiles = profiles;
  }

  @GetMapping
  @Operation(summary = "Search verified therapists who are accepting new patients")
  PageResponse<PublicProfileResponse> search(
      @RequestParam(required = false) Set<Concern> concerns,
      @RequestParam(required = false) Set<Approach> approaches,
      @RequestParam(required = false) @Size(max = 5) Set<@Size(max = 35) String> languages,
      @RequestParam(required = false) Set<SessionFormat> formats,
      @RequestParam(required = false) Gender gender,
      @RequestParam(required = false) @PositiveOrZero Long maxPriceMinor,
      @RequestParam(required = false) @Size(max = 100) String query,
      @RequestParam(defaultValue = "RATING") TherapistDirectory.SortBy sort,
      @RequestParam(defaultValue = "0") @Min(0) int page,
      @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {

    TherapistDirectory.SearchCriteria criteria =
        new TherapistDirectory.SearchCriteria(
            concerns, approaches, languages, formats, gender, maxPriceMinor, query);

    return PageResponse.of(
        directory
            .search(criteria, sort, PageRequest.of(page, size))
            .map(PublicProfileResponse::of));
  }

  @GetMapping("/{therapistId}")
  @Operation(summary = "One therapist's public profile")
  PublicProfileResponse byId(@PathVariable UUID therapistId) {
    return PublicProfileResponse.of(profiles.requireDiscoverable(therapistId));
  }
}
