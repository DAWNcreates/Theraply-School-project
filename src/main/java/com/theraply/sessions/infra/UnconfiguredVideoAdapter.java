package com.theraply.sessions.infra;

import com.theraply.sessions.domain.VideoPort;
import com.theraply.shared.integration.IntegrationUnavailableException;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Placeholder when no video provider is configured, so the application starts and everything else
 * works; joining a session then fails with 503 rather than the whole context refusing to load.
 */
@Configuration(proxyBeanMethods = false)
class UnconfiguredVideoAdapter {

  @Bean
  @ConditionalOnMissingBean(VideoPort.class)
  VideoPort unconfiguredVideoPort() {
    return new VideoPort() {
      @Override
      public String createRoom(
          UUID sessionId, com.theraply.shared.vocabulary.Vocabularies.SessionFormat mode) {
        throw new IntegrationUnavailableException("video");
      }

      @Override
      public JoinTicket issueJoinToken(String roomRef, UUID sessionId, UUID participantId) {
        throw new IntegrationUnavailableException("video");
      }

      @Override
      public void closeRoom(String roomRef) {
        throw new IntegrationUnavailableException("video");
      }
    };
  }
}
