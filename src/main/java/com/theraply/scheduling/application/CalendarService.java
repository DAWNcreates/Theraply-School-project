package com.theraply.scheduling.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.scheduling.domain.Appointment;
import com.theraply.scheduling.domain.CalendarFeedToken;
import com.theraply.scheduling.infra.AppointmentRepository;
import com.theraply.scheduling.infra.CalendarFeedTokenRepository;
import com.theraply.scheduling.infra.IcsWriter;
import com.theraply.shared.error.NotFoundException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Calendar export: one appointment at a time, or a subscription feed (section 5.6).
 *
 * <p>The feed URL is a bearer credential handed to a calendar client that cannot authenticate, so
 * it is treated like one: 256 bits from a secure random source, stored only as a SHA-256 hash, and
 * revocable. Issuing a new one revokes the old, so a URL that leaked stops working as soon as the
 * user asks for a replacement. Lookup is by hash rather than by comparing secrets, so there is no
 * secret-dependent comparison to time; the hash is unsalted and uniterated on purpose, because the
 * input is 256 random bits rather than a password and is not guessable by brute force.
 */
@Service
public class CalendarService {

  /** How much of the calendar a subscription shows: the recent past and the booked future. */
  private static final Duration FEED_PAST = Duration.ofDays(30);

  private static final Duration FEED_FUTURE = Duration.ofDays(365);

  private final CalendarFeedTokenRepository tokens;
  private final AppointmentRepository appointments;
  private final IcsWriter ics;
  private final AuditService audit;
  private final Clock clock;
  private final SecureRandom random = new SecureRandom();

  CalendarService(
      CalendarFeedTokenRepository tokens,
      AppointmentRepository appointments,
      IcsWriter ics,
      AuditService audit,
      Clock clock) {
    this.tokens = tokens;
    this.appointments = appointments;
    this.ics = ics;
    this.audit = audit;
    this.clock = clock;
  }

  /**
   * Issues a feed token and revokes any earlier one.
   *
   * @return the clear token, which is never stored and cannot be recovered afterwards
   */
  @Transactional
  public String issueFeedToken(UUID userId) {
    Instant now = clock.instant();
    tokens.findByUserId(userId).stream()
        .filter(CalendarFeedToken::isActive)
        .forEach(token -> token.revoke(now));

    byte[] secret = new byte[32];
    random.nextBytes(secret);
    String clear = Base64.getUrlEncoder().withoutPadding().encodeToString(secret);

    tokens.save(new CalendarFeedToken(userId, hash(clear), now));
    audit.record(
        new AuditEntry(
            "CALENDAR_FEED_TOKEN_ISSUED",
            "CALENDAR_FEED",
            userId.toString(),
            null,
            AuditOutcome.SUCCESS));
    return clear;
  }

  @Transactional
  public void revokeFeedTokens(UUID userId) {
    Instant now = clock.instant();
    tokens.findByUserId(userId).forEach(token -> token.revoke(now));
  }

  /**
   * The calendar behind a feed token.
   *
   * @throws com.theraply.shared.error.ApiException 404 for an unknown or revoked token, so a
   *     guessed URL cannot be told apart from a revoked one
   */
  @Transactional(readOnly = true)
  public String feed(String clearToken) {
    CalendarFeedToken token =
        tokens
            .findByTokenHash(hash(clearToken))
            .filter(CalendarFeedToken::isActive)
            .orElseThrow(NotFoundException::new);

    Instant now = clock.instant();
    List<Appointment> entries =
        appointments.findInWindow(token.getUserId(), now.minus(FEED_PAST), now.plus(FEED_FUTURE));
    return ics.write(entries, now);
  }

  /** One appointment as a downloadable calendar entry. */
  @Transactional(readOnly = true)
  public String single(Appointment appointment) {
    return ics.write(List.of(appointment), clock.instant());
  }

  private static String hash(String token) {
    try {
      MessageDigest digest = MessageDigest.getInstance("SHA-256");
      return Base64.getUrlEncoder()
          .withoutPadding()
          .encodeToString(digest.digest(token.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException("SHA-256 is required by every JRE", e);
    }
  }
}
