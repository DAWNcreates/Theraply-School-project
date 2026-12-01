package com.theraply.messaging.infra;

import com.theraply.messaging.domain.Attachment;
import com.theraply.messaging.domain.FileStoragePort;
import com.theraply.messaging.domain.ScanPort;
import com.theraply.shared.integration.IntegrationUnavailableException;
import java.io.InputStream;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Placeholders for the messaging integrations when no adapter is configured, so production starts
 * and every other feature works, failing only when an attachment is actually used.
 *
 * <p>The scanner's placeholder is the exception: it does not throw, it returns {@code FAILED}. A
 * scanner that cannot run must not stop a message being sent, and a file that was never scanned
 * must never be served — failing closed rather than failing loudly is the safe reading of N13 here.
 */
@Configuration(proxyBeanMethods = false)
class UnconfiguredMessagingAdapters {

  @Bean
  @ConditionalOnMissingBean(FileStoragePort.class)
  FileStoragePort unconfiguredFileStorage() {
    return new FileStoragePort() {
      @Override
      public StoredFile store(InputStream content, String contentType) {
        throw new IntegrationUnavailableException("file-storage");
      }

      @Override
      public InputStream read(String storageKey) {
        throw new IntegrationUnavailableException("file-storage");
      }

      @Override
      public void delete(String storageKey) {
        throw new IntegrationUnavailableException("file-storage");
      }
    };
  }

  @Bean
  @ConditionalOnMissingBean(ScanPort.class)
  ScanPort unconfiguredScanner() {
    return content -> Attachment.ScanStatus.FAILED;
  }
}
