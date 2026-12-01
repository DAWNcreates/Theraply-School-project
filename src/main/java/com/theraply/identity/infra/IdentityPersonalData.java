package com.theraply.identity.infra;

import com.theraply.identity.domain.User;
import com.theraply.shared.privacy.PersonalDataContributor;
import java.time.Clock;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * The account itself (N12).
 *
 * <p>Erasure here is anonymisation, not deletion, and that is deliberate: rows in other modules —
 * an invoice that must be kept, an appointment the therapist also attended, an append-only audit
 * entry (N6) — point at this account. Deleting it would either cascade into records that are not
 * the patient's alone, or leave dangling references. Anonymising it removes every identifier while
 * keeping those references valid, and the account can never be signed in to again.
 *
 * <p>The replacement address uses the {@code .invalid} reserved domain (RFC 2606), so it can never
 * belong to anyone or be delivered to.
 */
@Component
class IdentityPersonalData implements PersonalDataContributor {

  private final UserRepository users;
  private final ConsentRepository consents;
  private final ExternalIdentityRepository externalIdentities;
  private final RefreshTokenRepository refreshTokens;
  private final NotificationPreferenceRepository notificationPreferences;
  private final PasswordEncoder passwordEncoder;
  private final Clock clock;

  IdentityPersonalData(
      UserRepository users,
      ConsentRepository consents,
      ExternalIdentityRepository externalIdentities,
      RefreshTokenRepository refreshTokens,
      NotificationPreferenceRepository notificationPreferences,
      PasswordEncoder passwordEncoder,
      Clock clock) {
    this.users = users;
    this.consents = consents;
    this.externalIdentities = externalIdentities;
    this.refreshTokens = refreshTokens;
    this.notificationPreferences = notificationPreferences;
    this.passwordEncoder = passwordEncoder;
    this.clock = clock;
  }

  @Override
  public String sectionName() {
    return "account";
  }

  @Override
  @Transactional(readOnly = true)
  public List<Map<String, Object>> export(UUID userId) {
    List<Map<String, Object>> rows = new ArrayList<>();
    users
        .findById(userId)
        .ifPresent(
            user -> {
              Map<String, Object> row = new LinkedHashMap<>();
              row.put("type", "account");
              row.put("email", user.getEmail());
              row.put("role", user.getRole());
              row.put("status", user.getStatus());
              row.put("locale", user.getLocale());
              row.put("timeZone", user.getTimeZone());
              row.put("country", user.getCountry());
              row.put("dateOfBirth", user.getDateOfBirth());
              row.put("createdAt", user.getCreatedAt());
              rows.add(row);
            });

    for (var consent : consents.findByUserIdOrderByGrantedAtDesc(userId)) {
      Map<String, Object> row = new LinkedHashMap<>();
      row.put("type", "consent");
      row.put("consentType", consent.getType());
      row.put("version", consent.getVersion());
      row.put("grantedAt", consent.getGrantedAt());
      row.put("withdrawnAt", consent.getWithdrawnAt());
      rows.add(row);
    }

    for (var preference : notificationPreferences.findByUserId(userId)) {
      Map<String, Object> row = new LinkedHashMap<>();
      row.put("type", "notificationPreference");
      row.put("notificationType", preference.getType());
      row.put("channel", preference.getChannel());
      row.put("enabled", preference.isEnabled());
      rows.add(row);
    }
    return rows;
  }

  @Override
  @Transactional
  public Map<String, Integer> erase(UUID userId) {
    Map<String, Integer> done = new LinkedHashMap<>();

    refreshTokens.revokeAllForUser(userId, clock.instant());
    var identities = externalIdentities.findByUserId(userId);
    externalIdentities.deleteAll(identities);
    done.put("externalIdentities", identities.size());

    var preferences = notificationPreferences.findByUserId(userId);
    notificationPreferences.deleteAll(preferences);
    done.put("notificationPreferences", preferences.size());

    done.put(
        "account",
        users
            .findById(userId)
            .map(
                user -> {
                  anonymise(user);
                  users.save(user);
                  return 1;
                })
            .orElse(0));
    return done;
  }

  private void anonymise(User user) {
    // A password nobody knows, so the account cannot be signed in to even if the status check is
    // ever bypassed.
    user.anonymise(
        "erased-" + UUID.randomUUID() + "@erased.invalid",
        passwordEncoder.encode(UUID.randomUUID().toString()),
        clock.instant());
  }
}
