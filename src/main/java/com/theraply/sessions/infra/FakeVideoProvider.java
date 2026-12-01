package com.theraply.sessions.infra;

import com.theraply.sessions.domain.VideoPort;
import com.theraply.shared.config.NonProductionComponent;
import com.theraply.shared.vocabulary.Vocabularies.SessionFormat;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Duration;
import java.util.Base64;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * A stand-in video provider so demo and tests run offline. Active unless a real adapter is selected
 * with {@code theraply.integrations.video}.
 *
 * <p>The tokens it issues are deterministic and carry no cryptography worth the name — they exist
 * so tests can assert that a token is scoped to one room, one participant and a short window, which
 * is the property a real provider must also satisfy. This class implements {@link
 * NonProductionComponent}, so production refuses to start while it is active.
 */
@Component
@ConditionalOnProperty(
    name = "theraply.integrations.video",
    havingValue = "fake",
    matchIfMissing = true)
class FakeVideoProvider implements VideoPort, NonProductionComponent {

  /** Short on purpose: a token copied out of a browser should stop working quickly. */
  private static final Duration TOKEN_TTL = Duration.ofMinutes(10);

  private final Clock clock;

  FakeVideoProvider(Clock clock) {
    this.clock = clock;
  }

  @Override
  public String createRoom(UUID sessionId, SessionFormat mode) {
    // Audio reuses a video room with video disabled, as the brief describes; the fake records the
    // distinction in the reference so tests can see it was honoured.
    return "fake-room:" + mode.name().toLowerCase(java.util.Locale.ROOT) + ":" + sessionId;
  }

  @Override
  public JoinTicket issueJoinToken(String roomRef, UUID sessionId, UUID participantId) {
    // Bound to the room, the session, the participant and the minute it was issued: a token for
    // another room or another person hashes differently and would not verify.
    long window = clock.instant().plus(TOKEN_TTL).getEpochSecond();
    String material = roomRef + "|" + sessionId + "|" + participantId + "|" + window;
    return new JoinTicket(roomRef, digest(material), TOKEN_TTL);
  }

  @Override
  public void closeRoom(String roomRef) {
    // Nothing to release: the fake holds no state.
  }

  private static String digest(String material) {
    try {
      MessageDigest sha = MessageDigest.getInstance("SHA-256");
      return Base64.getUrlEncoder()
          .withoutPadding()
          .encodeToString(sha.digest(material.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException("SHA-256 is required by every JRE", e);
    }
  }

  @Override
  public String describe() {
    return "FakeVideoProvider (no real rooms; tokens are deterministic and not secure)";
  }
}
