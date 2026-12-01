package com.theraply.identity.infra;

import com.theraply.identity.ConsentType;
import com.theraply.identity.domain.Consent;
import com.theraply.identity.domain.User;
import com.theraply.shared.security.Role;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Locale;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Creates the first administrator, since admin accounts cannot be registered through the API.
 * Configure {@code theraply.identity.bootstrap-admin.email} and {@code ...password}; in production
 * both come from the environment. Does nothing when the address already exists, so restarts are
 * safe and an existing admin's password is never reset.
 */
@Component
class AdminBootstrap implements ApplicationRunner {

  @ConfigurationProperties("theraply.identity.bootstrap-admin")
  record BootstrapAdminProperties(String email, String password) {

    boolean isConfigured() {
      return email != null && !email.isBlank() && password != null && !password.isBlank();
    }

    /** Never print the credentials. */
    @Override
    public String toString() {
      return "BootstrapAdminProperties[configured=" + isConfigured() + "]";
    }
  }

  private static final Logger log = LoggerFactory.getLogger(AdminBootstrap.class);

  private final BootstrapAdminProperties properties;
  private final UserRepository users;
  private final ConsentRepository consents;
  private final IdentityProperties identityProperties;
  private final PasswordEncoder passwordEncoder;
  private final Clock clock;

  AdminBootstrap(
      BootstrapAdminProperties properties,
      UserRepository users,
      ConsentRepository consents,
      IdentityProperties identityProperties,
      PasswordEncoder passwordEncoder,
      Clock clock) {
    this.properties = properties;
    this.users = users;
    this.consents = consents;
    this.identityProperties = identityProperties;
    this.passwordEncoder = passwordEncoder;
    this.clock = clock;
  }

  @Override
  @Transactional
  public void run(ApplicationArguments args) {
    if (!properties.isConfigured()) {
      return;
    }
    String normalized = User.normalizeEmail(properties.email());
    if (users.existsByEmailNormalized(normalized)) {
      return;
    }

    Instant now = clock.instant();
    User admin =
        User.register(
            properties.email(),
            passwordEncoder.encode(properties.password()),
            Role.ADMIN,
            Locale.ENGLISH,
            ZoneId.of("UTC"),
            "",
            // Staff accounts are not subject to the patient age policy, but the column is set so
            // the
            // account is never treated as age-unverified.
            LocalDate.of(1970, 1, 1),
            now);
    admin.activate(now);
    users.save(admin);

    consents.save(
        new Consent(admin.getId(), ConsentType.TERMS, identityProperties.termsVersion(), now));
    consents.save(
        new Consent(admin.getId(), ConsentType.PRIVACY, identityProperties.privacyVersion(), now));

    log.info("Bootstrap administrator created userId={}", admin.getId());
  }
}
