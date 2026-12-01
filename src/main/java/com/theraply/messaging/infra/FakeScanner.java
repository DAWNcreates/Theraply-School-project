package com.theraply.messaging.infra;

import com.theraply.messaging.domain.Attachment;
import com.theraply.messaging.domain.ScanPort;
import com.theraply.shared.config.NonProductionComponent;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * A deterministic stand-in for a real scanner, so demo and tests run offline. Active unless a real
 * adapter is selected with {@code theraply.integrations.scanner}.
 *
 * <p>Recognises the EICAR test string, which is the standard harmless way to prove that a scanning
 * path actually rejects something rather than waving everything through.
 */
@Component
@ConditionalOnProperty(
    name = "theraply.integrations.scanner",
    havingValue = "fake",
    matchIfMissing = true)
class FakeScanner implements ScanPort, NonProductionComponent {

  /** The first bytes of the EICAR anti-malware test file. */
  private static final byte[] EICAR_PREFIX =
      "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR".getBytes(StandardCharsets.US_ASCII);

  @Override
  public Attachment.ScanStatus scan(InputStream content) {
    try {
      byte[] head = content.readNBytes(EICAR_PREFIX.length);
      return Arrays.equals(head, EICAR_PREFIX)
          ? Attachment.ScanStatus.INFECTED
          : Attachment.ScanStatus.CLEAN;
    } catch (IOException e) {
      // Unreadable means unproven, and unproven means not served (N13).
      return Attachment.ScanStatus.FAILED;
    }
  }

  @Override
  public String describe() {
    return "FakeScanner (recognises only the EICAR test string; no real malware scanning)";
  }
}
