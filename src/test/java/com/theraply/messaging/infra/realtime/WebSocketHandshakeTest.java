package com.theraply.messaging.infra.realtime;

import static org.assertj.core.api.Assertions.assertThat;

import com.theraply.TestcontainersConfiguration;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.time.Duration;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;

/**
 * The handshake itself, against a real server.
 *
 * <p>A browser cannot put a bearer token on a WebSocket handshake, so the HTTP chain must let it
 * through; authentication happens on the STOMP CONNECT frame ({@link StompAuthorizationTest}).
 * Before this test the handshake was caught by {@code anyRequest().authenticated()} and every
 * browser got a 401 — invisible to the interceptor-level tests.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
class WebSocketHandshakeTest {

  @LocalServerPort int port;

  @Test
  void aBrowserCanOpenTheSocketWithoutAnAuthorizationHeader() throws Exception {
    WebSocket socket =
        HttpClient.newHttpClient()
            .newWebSocketBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .buildAsync(URI.create("ws://localhost:" + port + "/ws"), new WebSocket.Listener() {})
            .get(10, TimeUnit.SECONDS);

    assertThat(socket.isInputClosed()).isFalse();
    socket.abort();
  }
}
