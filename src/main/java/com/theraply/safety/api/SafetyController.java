package com.theraply.safety.api;

import com.theraply.safety.RiskLevel;
import com.theraply.safety.SafetySource;
import com.theraply.safety.application.CrisisResourceService;
import com.theraply.safety.application.IncidentService;
import com.theraply.safety.domain.CrisisResource;
import com.theraply.safety.domain.SafetyIncident;
import com.theraply.shared.security.CurrentUser;
import com.theraply.shared.security.PublicEndpoint;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Crisis resources and the safety review queue (section 5.15).
 *
 * <p>There is deliberately no endpoint that assesses arbitrary text: assessment is an in-process
 * call made by the modules that own the text. An open assessment endpoint would be a free probe of
 * the lexicon and the classifier.
 *
 * <p>Incidents carry levels, sources and timestamps only. Nothing here returns what a patient
 * wrote.
 */
@RestController
@RequestMapping("/api/v1")
@Validated
@Tag(name = "Safety")
class SafetyController {

  @Schema(
      description =
          "A crisis contact. `verified` false means nobody has checked it; production never serves "
              + "those, and demo placeholders say PLACEHOLDER in their own text.")
  record ResourceResponse(
      UUID resourceId,
      String country,
      String language,
      CrisisResource.Type type,
      String name,
      String contact,
      String hours,
      boolean verified,
      boolean placeholder,
      String verifiedBy,
      Instant verifiedAt) {

    static ResourceResponse of(CrisisResource resource) {
      return new ResourceResponse(
          resource.getId(),
          resource.getCountry(),
          resource.getLanguage(),
          resource.getType(),
          resource.getName(),
          resource.getContact(),
          resource.getHours(),
          resource.isVerified(),
          resource.isPlaceholder(),
          resource.getVerifiedBy(),
          resource.getVerifiedAt());
    }
  }

  record CreateResourceRequest(
      @NotBlank @Pattern(regexp = "[A-Za-z]{2}") String country,
      @NotBlank @Size(max = 8) String language,
      @NotNull CrisisResource.Type type,
      @NotBlank @Size(max = 200) String name,
      @NotBlank @Size(max = 200) String contact,
      @Size(max = 200) String hours) {}

  @Schema(
      description = "Who checked this resource. Required: a verification without a name is none.")
  record VerifyRequest(@NotBlank @Size(max = 200) String verifiedBy) {}

  @Schema(description = "An incident as the review queue sees it. No text, by design.")
  record IncidentResponse(
      UUID incidentId,
      UUID patientId,
      SafetyIncident.Kind kind,
      RiskLevel level,
      boolean urgent,
      SafetyIncident.Status status,
      SafetySource source,
      UUID sourceRef,
      Instant openedAt,
      Instant acknowledgedAt,
      Instant reviewStartedAt,
      Instant resolvedAt,
      String resolutionCode) {

    static IncidentResponse of(SafetyIncident incident) {
      return new IncidentResponse(
          incident.getId(),
          incident.getPatientId(),
          incident.getKind(),
          incident.getLevel(),
          incident.isUrgent(),
          incident.getStatus(),
          incident.getSource(),
          incident.getSourceRef(),
          incident.getOpenedAt(),
          incident.getAcknowledgedAt(),
          incident.getReviewStartedAt(),
          incident.getResolvedAt(),
          incident.getResolutionCode());
    }
  }

  record ResolveRequest(
      @NotBlank @Pattern(regexp = "[A-Z_]{1,40}", message = "must be an uppercase code")
          String resolutionCode) {}

  record IncidentPage(List<IncidentResponse> content, long totalElements) {}

  private final CrisisResourceService resources;
  private final IncidentService incidents;

  SafetyController(CrisisResourceService resources, IncidentService incidents) {
    this.resources = resources;
    this.incidents = incidents;
  }

  // --- public ---

  @GetMapping("/safety/resources")
  @PublicEndpoint("Crisis resources must be reachable by anyone, signed in or not")
  @Operation(
      summary = "Crisis resources for a country",
      description =
          "Resources in the requested language come first, but others are never withheld: in a "
              + "crisis a line in another language is better than none.")
  List<ResourceResponse> publicResources(
      @RequestParam(required = false) @Pattern(regexp = "[A-Za-z]{2}") String country,
      @RequestParam(required = false) @Size(max = 8) String lang) {
    return resources.forCountry(country, lang).stream().map(ResourceResponse::of).toList();
  }

  // --- administration: resources ---

  @GetMapping("/admin/safety/resources")
  @PreAuthorize("hasRole('ADMIN')")
  @Operation(summary = "Every active resource, verified or not")
  List<ResourceResponse> allResources() {
    return resources.all().stream().map(ResourceResponse::of).toList();
  }

  @PostMapping("/admin/safety/resources")
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("hasRole('ADMIN')")
  @Operation(summary = "Add a resource", description = "Unverified until someone verifies it.")
  ResourceResponse createResource(@Valid @RequestBody CreateResourceRequest request) {
    return ResourceResponse.of(
        resources.create(
            request.country(),
            request.language(),
            request.type(),
            request.name(),
            request.contact(),
            request.hours()));
  }

  @PostMapping("/admin/safety/resources/{resourceId}/verify")
  @PreAuthorize("hasRole('ADMIN')")
  @Operation(
      summary = "Record that a named person checked this resource",
      description = "A placeholder cannot be verified; replace it with a real resource.")
  ResourceResponse verify(
      @PathVariable UUID resourceId, @Valid @RequestBody VerifyRequest request) {
    return ResourceResponse.of(resources.verify(resourceId, request.verifiedBy()));
  }

  @PostMapping("/admin/safety/resources/{resourceId}/deactivate")
  @PreAuthorize("hasRole('ADMIN')")
  @Operation(summary = "Stop showing a resource")
  ResourceResponse deactivate(@PathVariable UUID resourceId) {
    return ResourceResponse.of(resources.deactivate(resourceId));
  }

  // --- administration: incidents ---

  @GetMapping("/admin/safety/incidents")
  @PreAuthorize("hasRole('ADMIN')")
  @Operation(summary = "The review queue", description = "Urgent first, then oldest first.")
  IncidentPage queue(
      @RequestParam(required = false) List<SafetyIncident.Status> status,
      @RequestParam(defaultValue = "0") @Min(0) int page,
      @RequestParam(defaultValue = "50") @Min(1) @Max(200) int size) {
    var found = incidents.queue(status, PageRequest.of(page, size));
    return new IncidentPage(
        found.getContent().stream().map(IncidentResponse::of).toList(), found.getTotalElements());
  }

  @PostMapping("/admin/safety/incidents/{incidentId}/acknowledge")
  @PreAuthorize("hasRole('ADMIN')")
  @Operation(summary = "Acknowledge an incident")
  IncidentResponse acknowledge(@PathVariable UUID incidentId) {
    return IncidentResponse.of(incidents.acknowledge(incidentId, CurrentUser.require().id()));
  }

  @PostMapping("/admin/safety/incidents/{incidentId}/review")
  @PreAuthorize("hasRole('ADMIN')")
  @Operation(summary = "Start reviewing an incident")
  IncidentResponse review(@PathVariable UUID incidentId) {
    return IncidentResponse.of(incidents.startReview(incidentId));
  }

  @PostMapping("/admin/safety/incidents/{incidentId}/resolve")
  @PreAuthorize("hasRole('ADMIN')")
  @Operation(summary = "Resolve an incident", description = "With a code, never a narrative.")
  IncidentResponse resolve(
      @PathVariable UUID incidentId, @Valid @RequestBody ResolveRequest request) {
    return IncidentResponse.of(
        incidents.resolve(incidentId, CurrentUser.require().id(), request.resolutionCode()));
  }
}
