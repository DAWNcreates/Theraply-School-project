package com.theraply.safety.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.safety.RiskAssessment;
import com.theraply.safety.domain.CrisisResource;
import com.theraply.safety.infra.CrisisResourceRepository;
import com.theraply.shared.error.BusinessRuleException;
import com.theraply.shared.error.NotFoundException;
import java.time.Clock;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Crisis resources: what is shown, and who vouched for it (section 6.4).
 *
 * <p>The serving rule is the whole point of this class. With {@code serveUnverifiedResources} off —
 * which production requires — only resources a named person verified are ever returned, so a
 * placeholder or an unchecked number can never reach someone in crisis. In demo the placeholders
 * are shown, and every placeholder says PLACEHOLDER in its own name and contact.
 */
@Service
public class CrisisResourceService {

  private final CrisisResourceRepository resources;
  private final SafetyProperties properties;
  private final AuditService audit;
  private final Clock clock;

  CrisisResourceService(
      CrisisResourceRepository resources,
      SafetyProperties properties,
      AuditService audit,
      Clock clock) {
    this.resources = resources;
    this.properties = properties;
    this.audit = audit;
    this.clock = clock;
  }

  /**
   * Resources for a country, preferring the requested language but never withholding the rest: in a
   * crisis, a line in another language is better than no line.
   */
  @Transactional(readOnly = true)
  public List<CrisisResource> forCountry(String country, String language) {
    String code = country == null || country.isBlank() ? properties.defaultCountry() : country;
    String lang = language == null ? "" : language.toLowerCase(Locale.ROOT);

    return resources.findByCountryAndActiveTrue(code.toUpperCase(Locale.ROOT)).stream()
        .filter(resource -> properties.serveUnverifiedResources() || resource.isVerified())
        .sorted(
            Comparator.comparing((CrisisResource r) -> !r.getLanguage().equalsIgnoreCase(lang))
                .thenComparing(CrisisResource::getType))
        .toList();
  }

  public List<RiskAssessment.CrisisContact> contactsFor(String country, String language) {
    return forCountry(country, language).stream()
        .map(
            resource ->
                new RiskAssessment.CrisisContact(
                    resource.getName(),
                    resource.getContact(),
                    resource.getType().name(),
                    resource.getHours(),
                    resource.isVerified()))
        .toList();
  }

  // --- administration ---

  @Transactional(readOnly = true)
  public List<CrisisResource> all() {
    return resources.findByActiveTrue();
  }

  @Transactional
  public CrisisResource create(
      String country,
      String language,
      CrisisResource.Type type,
      String name,
      String contact,
      String hours) {
    CrisisResource resource =
        resources.save(
            new CrisisResource(
                country.toUpperCase(Locale.ROOT),
                language.toLowerCase(Locale.ROOT),
                type,
                name,
                contact,
                hours,
                clock.instant()));
    record("CRISIS_RESOURCE_CREATED", resource.getId());
    return resource;
  }

  /**
   * Records that a named person checked this resource. The name is required and stored, because
   * "verified" without a who is not a verification.
   */
  @Transactional
  public CrisisResource verify(UUID resourceId, String verifiedBy) {
    CrisisResource resource = resources.findById(resourceId).orElseThrow(NotFoundException::new);
    try {
      resource.verify(verifiedBy, clock.instant());
    } catch (IllegalStateException e) {
      throw new BusinessRuleException("placeholder-cannot-be-verified");
    }
    record("CRISIS_RESOURCE_VERIFIED", resourceId);
    return resources.save(resource);
  }

  @Transactional
  public CrisisResource deactivate(UUID resourceId) {
    CrisisResource resource = resources.findById(resourceId).orElseThrow(NotFoundException::new);
    resource.deactivate(clock.instant());
    record("CRISIS_RESOURCE_DEACTIVATED", resourceId);
    return resources.save(resource);
  }

  private void record(String action, UUID resourceId) {
    audit.record(
        new AuditEntry(
            action, "CRISIS_RESOURCE", resourceId.toString(), null, AuditOutcome.SUCCESS));
  }
}
