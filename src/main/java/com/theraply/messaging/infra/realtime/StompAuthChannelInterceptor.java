package com.theraply.messaging.infra.realtime;

import com.theraply.messaging.application.ConversationService;
import com.theraply.shared.security.Role;
import java.security.Principal;
import java.util.List;
import java.util.UUID;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;

/**
 * Authenticates the STOMP CONNECT frame and authorises every SUBSCRIBE (section 5.7).
 *
 * <p>This is the whole of WebSocket security. A handshake does not pass through the HTTP filter
 * chain's method security, so {@code @PreAuthorize} on the REST controllers protects nothing here:
 * without this interceptor anyone who could open a socket could subscribe to any conversation's
 * topic and read two other people's therapy.
 *
 * <p>The token is taken from the CONNECT frame rather than a query parameter, because a URL ends up
 * in proxy logs, browser history and referrer headers (N7).
 */
@Component
class StompAuthChannelInterceptor implements ChannelInterceptor {

  /** Header the client puts its bearer token in on CONNECT. */
  private static final String AUTHORIZATION = "Authorization";

  private static final String BEARER = "Bearer ";

  private final JwtDecoder jwtDecoder;
  private final ConversationService conversations;

  StompAuthChannelInterceptor(JwtDecoder jwtDecoder, ConversationService conversations) {
    this.jwtDecoder = jwtDecoder;
    this.conversations = conversations;
  }

  @Override
  public Message<?> preSend(Message<?> message, MessageChannel channel) {
    StompHeaderAccessor accessor =
        MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
    if (accessor == null || accessor.getCommand() == null) {
      return message;
    }

    switch (accessor.getCommand()) {
      case CONNECT -> accessor.setUser(authenticate(accessor));
      case SUBSCRIBE -> authoriseSubscribe(accessor);
      case SEND ->
          // There is no application destination: sending goes through the REST endpoint so that
          // it is audited, rate-limited and assessed for safety in exactly one place.
          throw new IllegalArgumentException("Publishing over STOMP is not supported");
      default -> {
        // DISCONNECT and the acknowledgement frames need no authorization of their own.
      }
    }
    return message;
  }

  private Authentication authenticate(StompHeaderAccessor accessor) {
    String header = firstHeader(accessor, AUTHORIZATION);
    if (header == null || !header.startsWith(BEARER)) {
      throw new AuthenticationCredentialsNotFoundException("A bearer token is required to connect");
    }
    try {
      Jwt jwt = jwtDecoder.decode(header.substring(BEARER.length()));
      // Parsed the same way as the HTTP side so the two cannot drift apart.
      UUID.fromString(jwt.getSubject());
      Role.valueOf(jwt.getClaimAsString("role"));
      return new JwtAuthenticationToken(jwt, List.of(), jwt.getSubject());
    } catch (RuntimeException e) {
      throw new AuthenticationCredentialsNotFoundException("The token could not be verified");
    }
  }

  /**
   * A subscriber must be a participant of the conversation whose topic they are asking for. {@code
   * requireParticipant} throws a 404-equivalent when they are not.
   */
  private void authoriseSubscribe(StompHeaderAccessor accessor) {
    Principal user = accessor.getUser();
    if (user == null) {
      throw new AuthenticationCredentialsNotFoundException("Not connected");
    }
    String destination = accessor.getDestination();
    if (destination == null
        || !destination.startsWith(MessagingWebSocketConfig.CONVERSATION_TOPIC)) {
      throw new IllegalArgumentException("Unknown destination");
    }

    UUID conversationId =
        UUID.fromString(
            destination.substring(MessagingWebSocketConfig.CONVERSATION_TOPIC.length()));
    conversations.requireParticipant(conversationId, UUID.fromString(user.getName()));
  }

  private static String firstHeader(StompHeaderAccessor accessor, String name) {
    List<String> values = accessor.getNativeHeader(name);
    return values == null || values.isEmpty() ? null : values.getFirst();
  }
}
