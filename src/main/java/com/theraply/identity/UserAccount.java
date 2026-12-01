package com.theraply.identity;

import com.theraply.shared.security.Role;
import java.time.ZoneId;
import java.util.Locale;
import java.util.UUID;

/**
 * Read-only view of an account for other modules. Deliberately excludes credentials, phone number
 * and date of birth: modules that need those must have a reason and go through the identity API.
 */
public record UserAccount(
    UUID id, Role role, UserStatus status, Locale locale, ZoneId timeZone, String country) {}
