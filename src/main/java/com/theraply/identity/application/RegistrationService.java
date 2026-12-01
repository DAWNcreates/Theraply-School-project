package com.theraply.identity.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.identity.ConsentType;
import com.theraply.identity.UserRegistered;
import com.theraply.identity.domain.AgePolicy;
import com.theraply.identity.domain.User;
import com.theraply.identity.infra.UserRepository;
import com.theraply.shared.security.Role;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Account creation (section 5.1). Terms and privacy consent are required in the same request, so no
 * account can exist without them (N4); the age policy is enforced here (N10).
 *
 * <p>ADMIN accounts are never created through this path: they come from bootstrap or from another
 * admin.
 */
@Service
public class RegistrationService {

  public record RegistrationCommand(
      String email,
      String password,
      Role role,
      Locale locale,
      ZoneId timeZone,
      String country,
      LocalDate dateOfBirth,
      Set<ConsentType> acceptedConsents) {

    /** Never print the address or the password. */
    @Override
    public String toString() {
      return "RegistrationCommand[role=" + role + ", country=" + country + "]";
    }
  }

  private final UserRepository users;
  private final ConsentService consents;
  private final AgePolicy agePolicy;
  private final PasswordEncoder passwordEncoder;
  private final ApplicationEventPublisher events;
  private final AuditService audit;
  private final Clock clock;

  RegistrationService(
      UserRepository users,
      ConsentService consents,
      AgePolicy agePolicy,
      PasswordEncoder passwordEncoder,
      ApplicationEventPublisher events,
      AuditService audit,
      Clock clock) {
    this.users = users;
    this.consents = consents;
    this.agePolicy = agePolicy;
    this.passwordEncoder = passwordEncoder;
    this.events = events;
    this.audit = audit;
    this.clock = clock;
  }

  @Transactional
  public User register(RegistrationCommand command) {
    Instant now = clock.instant();

    if (command.role() == Role.ADMIN) {
      // Defence in depth: the API layer already restricts the accepted roles.
      throw IdentityErrors.consentRequired("admin-registration-not-allowed");
    }
    requireConsents(command.acceptedConsents());
    requireEligibleAge(command.dateOfBirth(), now, command.timeZone());

    String normalized = User.normalizeEmail(command.email());
    if (users.existsByEmailNormalized(normalized)) {
      throw IdentityErrors.emailAlreadyRegistered();
    }

    User user =
        User.register(
            command.email(),
            passwordEncoder.encode(command.password()),
            command.role(),
            command.locale(),
            command.timeZone(),
            command.country(),
            command.dateOfBirth(),
            now);
    try {
      users.saveAndFlush(user);
    } catch (DataIntegrityViolationException e) {
      // Lost a race against a concurrent registration of the same address.
      throw IdentityErrors.emailAlreadyRegistered();
    }

    // Grants the required consents, which activates patients and leaves therapists PENDING.
    for (ConsentType type : requiredConsents()) {
      consents.grant(user.getId(), type);
    }
    for (ConsentType type : command.acceptedConsents()) {
      if (!type.isRequiredForActivation()) {
        consents.grant(user.getId(), type);
      }
    }

    audit.record(
        new AuditEntry(
            "USER_REGISTERED",
            "USER",
            user.getId().toString(),
            user.getRole() == Role.PATIENT ? user.getId() : null,
            AuditOutcome.SUCCESS));
    events.publishEvent(new UserRegistered(user.getId(), user.getRole(), now));
    return user;
  }

  private void requireConsents(Set<ConsentType> accepted) {
    for (ConsentType type : requiredConsents()) {
      if (accepted == null || !accepted.contains(type)) {
        throw IdentityErrors.consentRequired(type.name());
      }
    }
  }

  private void requireEligibleAge(LocalDate dateOfBirth, Instant now, ZoneId zone) {
    LocalDate today = now.atZone(zone == null ? ZoneId.of("UTC") : zone).toLocalDate();
    if (!agePolicy.isEligible(dateOfBirth, today)) {
      throw IdentityErrors.underMinimumAge(agePolicy.minimumAge());
    }
  }

  private static List<ConsentType> requiredConsents() {
    return Arrays.stream(ConsentType.values())
        .filter(ConsentType::isRequiredForActivation)
        .toList();
  }
}
