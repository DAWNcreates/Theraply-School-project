package com.theraply.identity.infra;

import com.theraply.identity.domain.OtpSender;
import com.theraply.shared.config.NonProductionComponent;
import com.theraply.shared.outbox.DevOutbox;
import java.util.Locale;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * Writes the code to the dev outbox instead of sending an SMS. Active unless a real adapter is
 * selected with {@code theraply.integrations.otp-sender}.
 */
@Component
@ConditionalOnProperty(
    name = "theraply.integrations.otp-sender",
    havingValue = "fake",
    matchIfMissing = true)
class FakeOtpSender implements OtpSender, NonProductionComponent {

  private final DevOutbox outbox;

  FakeOtpSender(DevOutbox outbox) {
    this.outbox = outbox;
  }

  @Override
  public void send(String destination, String code, Locale locale) {
    outbox.record("SMS", destination, "Theraply verification code", code);
  }

  @Override
  public String describe() {
    return "FakeOtpSender (codes go to the dev outbox, no SMS is sent)";
  }
}
