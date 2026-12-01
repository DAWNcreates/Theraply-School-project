package com.theraply.messaging.infra.realtime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.catchThrowable;

import com.theraply.AbstractIntegrationTest;
import com.theraply.identity.infra.jwt.AccessTokenIssuer;
import com.theraply.messaging.application.ConversationService;
import com.theraply.messaging.domain.Conversation;
import com.theraply.shared.error.NotFoundException;
import com.theraply.shared.security.Role;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.messaging.Message;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.MessageBuilder;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;

/**
 * Section 5.7: "authorization on every subscribe and send" and "subscribing to someone else's
 * conversation is refused".
 *
 * <p>This is the security test that matters most in the module. A WebSocket handshake does not pass
 * through the HTTP filter chain's method security, so the {@code @PreAuthorize} annotations on the
 * REST controllers protect nothing here — if the interceptor were removed, anyone who could open a
 * socket could subscribe to any conversation topic and read two other people's therapy, and every
 * REST test would still pass.
 *
 * <p>The interceptor is exercised directly with STOMP frames rather than over a real socket: that
 * keeps the assertions about authorization rather than about transport plumbing.
 */
class StompAuthorizationTest extends AbstractIntegrationTest {

  @Autowired StompAuthChannelInterceptor interceptor;
  @Autowired AccessTokenIssuer accessTokens;
  @Autowired ConversationService conversations;

  private static final UUID PATIENT = UUID.randomUUID();
  private static final UUID THERAPIST = UUID.randomUUID();

  private Conversation conversation() {
    return conversations.open(UUID.randomUUID(), PATIENT, THERAPIST);
  }

  private String tokenFor(UUID userId, Role role) {
    return accessTokens.issue(userId, role).value();
  }

  private Message<byte[]> connect(String token) {
    StompHeaderAccessor accessor = StompHeaderAccessor.create(StompCommand.CONNECT);
    if (token != null) {
      accessor.setNativeHeader("Authorization", "Bearer " + token);
    }
    accessor.setLeaveMutable(true);
    return MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());
  }

  private Message<byte[]> subscribe(UUID userId, String destination) {
    StompHeaderAccessor accessor = StompHeaderAccessor.create(StompCommand.SUBSCRIBE);
    accessor.setDestination(destination);
    accessor.setUser(() -> userId.toString());
    accessor.setLeaveMutable(true);
    return MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());
  }

  private static String topicOf(Conversation conversation) {
    return "/topic/conversations/" + conversation.getId();
  }

  // --- connecting ---

  @Test
  void aValidTokenAuthenticatesTheConnection() {
    Message<byte[]> frame = connect(tokenFor(PATIENT, Role.PATIENT));

    assertThat(catchThrowable(() -> interceptor.preSend(frame, null))).isNull();
  }

  @Test
  void connectingWithoutATokenIsRefused() {
    assertThatThrownBy(() -> interceptor.preSend(connect(null), null))
        .isInstanceOf(AuthenticationCredentialsNotFoundException.class);
  }

  @Test
  void connectingWithAForgedTokenIsRefused() {
    assertThatThrownBy(
            () ->
                interceptor.preSend(
                    connect("eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJub3BlIn0.not-a-real-signature"), null))
        .isInstanceOf(AuthenticationCredentialsNotFoundException.class);
  }

  // --- subscribing ---

  @Test
  void aParticipantMaySubscribeToTheirOwnConversation() {
    Conversation conversation = conversation();

    assertThat(
            catchThrowable(
                () -> interceptor.preSend(subscribe(PATIENT, topicOf(conversation)), null)))
        .isNull();
    assertThat(
            catchThrowable(
                () -> interceptor.preSend(subscribe(THERAPIST, topicOf(conversation)), null)))
        .isNull();
  }

  /** The one that matters: a stranger must not be able to listen in. */
  @Test
  void subscribingToSomeoneElsesConversationIsRefused() {
    Conversation conversation = conversation();
    UUID stranger = UUID.randomUUID();

    assertThatThrownBy(() -> interceptor.preSend(subscribe(stranger, topicOf(conversation)), null))
        .isInstanceOf(NotFoundException.class);
  }

  @Test
  void subscribingWithoutConnectingIsRefused() {
    StompHeaderAccessor accessor = StompHeaderAccessor.create(StompCommand.SUBSCRIBE);
    accessor.setDestination(topicOf(conversation()));
    accessor.setLeaveMutable(true);
    Message<byte[]> frame = MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());

    assertThatThrownBy(() -> interceptor.preSend(frame, null))
        .isInstanceOf(AuthenticationCredentialsNotFoundException.class);
  }

  @Test
  void subscribingToAnUnknownDestinationIsRefused() {
    assertThatThrownBy(() -> interceptor.preSend(subscribe(PATIENT, "/topic/everything"), null))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void subscribingToAConversationThatDoesNotExistIsRefused() {
    assertThatThrownBy(
            () ->
                interceptor.preSend(
                    subscribe(PATIENT, "/topic/conversations/" + UUID.randomUUID()), null))
        .isInstanceOf(NotFoundException.class);
  }

  // --- sending ---

  /**
   * There is no STOMP write path at all. Sending goes through the REST endpoint so that it is
   * audited, rate-limited and assessed for safety in exactly one place.
   */
  @Test
  void publishingOverTheSocketIsNotSupported() {
    StompHeaderAccessor accessor = StompHeaderAccessor.create(StompCommand.SEND);
    accessor.setDestination("/app/messages");
    accessor.setUser(() -> PATIENT.toString());
    accessor.setLeaveMutable(true);
    Message<byte[]> frame = MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());

    assertThatThrownBy(() -> interceptor.preSend(frame, null))
        .isInstanceOf(IllegalArgumentException.class);
  }

  /** The realtime frame is a nudge, not a delivery: it must never carry the message body. */
  @Test
  void theRealtimeNoticeCarriesNoMessageBody() {
    var notice =
        new RealtimeMessagePublisher.MessageNotice(
            UUID.randomUUID(),
            UUID.randomUUID(),
            PATIENT,
            com.theraply.messaging.MessageType.TEXT,
            java.time.Instant.now());

    // Every component is an identifier, an enum or a timestamp — there is nowhere to put text.
    List<Class<?>> componentTypes =
        java.util.Arrays.stream(RealtimeMessagePublisher.MessageNotice.class.getRecordComponents())
            .map(java.lang.reflect.RecordComponent::getType)
            .collect(java.util.stream.Collectors.toList());

    assertThat(componentTypes).doesNotContain(String.class);
    assertThat(notice.toString()).doesNotContain("body");
    assertThat(Map.of("notice", notice)).isNotEmpty();
  }
}
