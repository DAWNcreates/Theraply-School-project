package com.theraply.messaging.infra.realtime;

import com.theraply.shared.security.CorsProperties;
import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;

/**
 * Realtime message delivery over STOMP (section 5.7).
 *
 * <p>The simple in-memory broker is enough for a modular monolith on one node. Running more than
 * one instance needs an external relay, which is a deployment decision rather than a code one and
 * is noted in {@code docs/BACKLOG.md}.
 *
 * <p>Authorization is not configured here: it lives in {@link StompAuthChannelInterceptor}, which
 * authenticates the CONNECT frame from its JWT and checks every SUBSCRIBE against the conversation
 * being subscribed to. A WebSocket handshake bypasses the HTTP filter chain's method security, so
 * anything that only guarded the REST endpoints would leave this wide open.
 */
@Configuration
@EnableWebSocketMessageBroker
class MessagingWebSocketConfig implements WebSocketMessageBrokerConfigurer {

  /** Server-to-client destinations. Clients never publish to the broker directly. */
  static final String TOPIC_PREFIX = "/topic";

  static final String CONVERSATION_TOPIC = TOPIC_PREFIX + "/conversations/";

  private final StompAuthChannelInterceptor authInterceptor;
  private final CorsProperties cors;

  MessagingWebSocketConfig(StompAuthChannelInterceptor authInterceptor, CorsProperties cors) {
    this.authInterceptor = authInterceptor;
    this.cors = cors;
  }

  @Override
  public void configureMessageBroker(MessageBrokerRegistry registry) {
    registry.enableSimpleBroker(TOPIC_PREFIX);
    // No application destination prefix: sending is done over the authenticated REST endpoint, so
    // there is exactly one write path to audit, rate-limit and assess for safety.
    registry.setUserDestinationPrefix("/user");
  }

  @Override
  public void registerStompEndpoints(StompEndpointRegistry registry) {
    registry
        .addEndpoint("/ws")
        // The same strict allowlist as HTTP; a WebSocket origin check is the only thing standing
        // between this and cross-site hijacking, since browsers do not apply CORS to WebSockets.
        .setAllowedOrigins(cors.allowedOrigins().toArray(String[]::new));
  }

  @Override
  public void configureClientInboundChannel(ChannelRegistration registration) {
    registration.interceptors(authInterceptor);
  }
}
