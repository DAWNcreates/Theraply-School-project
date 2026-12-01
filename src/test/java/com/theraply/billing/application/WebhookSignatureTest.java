package com.theraply.billing.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.theraply.audit.AuditService;
import com.theraply.billing.domain.PaymentPort;
import com.theraply.billing.infra.PaymentRepository;
import com.theraply.billing.infra.SubscriptionRepository;
import com.theraply.billing.infra.WebhookEventRepository;
import com.theraply.shared.error.BusinessRuleException;
import com.theraply.shared.error.NotFoundException;
import com.theraply.shared.money.Money;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/**
 * An unauthenticated endpoint that changes subscription state has exactly one thing standing
 * between it and anyone on the internet: the provider's signature over the bytes it sent.
 *
 * <p>These tests pin the two halves of that — a callback the gateway does not vouch for is refused
 * and never reaches the handler, and the refusal is indistinguishable from an unknown provider, so
 * probing the endpoint teaches nothing.
 */
class WebhookSignatureTest {

  private static final Clock CLOCK =
      Clock.fixed(Instant.parse("2026-06-01T10:00:00Z"), ZoneOffset.UTC);

  private final WebhookEventRepository events = mock(WebhookEventRepository.class);
  private final SubscriptionRepository subscriptions = mock(SubscriptionRepository.class);
  private final PaymentRepository payments = mock(PaymentRepository.class);
  private final AuditService audit = mock(AuditService.class);

  private WebhookService serviceWith(PaymentPort gateway) {
    return new WebhookService(
        events, subscriptions, payments, gateway, audit, new ObjectMapper(), CLOCK);
  }

  /**
   * A gateway that answers a fixed verdict, so the service's own behaviour is what is under test.
   */
  private static PaymentPort gateway(String provider, boolean verifies) {
    return new PaymentPort() {
      @Override
      public ChargeResult charge(UUID payerId, Money amount, String description, String key) {
        throw new UnsupportedOperationException();
      }

      @Override
      public ChargeResult refund(String providerRef, Money amount) {
        throw new UnsupportedOperationException();
      }

      @Override
      public boolean verifyCallback(String signatureHeader, String rawBody) {
        return verifies;
      }

      @Override
      public String provider() {
        return provider;
      }
    };
  }

  private static String body() {
    return "{\"eventId\":\"evt-1\",\"eventType\":\"subscription.cancelled\",\"data\":{}}";
  }

  @Test
  void aCallbackTheGatewayDoesNotVouchForIsRefusedBeforeItIsEvenRead() {
    WebhookService service = serviceWith(gateway("fake", false));

    assertThatThrownBy(() -> service.handle("fake", "bad-signature", body()))
        .isInstanceOf(NotFoundException.class);

    verify(events, never()).save(any());
    verify(events, never()).saveAndFlush(any());
  }

  /**
   * The same 404 as an unknown provider: no oracle for whether a provider or signature was right.
   */
  @Test
  void anUnknownProviderAndABadSignatureAreIndistinguishable() {
    Class<?> unknownProvider =
        catchType(() -> serviceWith(gateway("fake", true)).handle("someone-else", "sig", body()));
    Class<?> badSignature =
        catchType(() -> serviceWith(gateway("fake", false)).handle("fake", "sig", body()));

    assertThat(unknownProvider).isEqualTo(badSignature).isEqualTo(NotFoundException.class);
  }

  @Test
  void aVerifiedButUnreadableBodyIsARequestError() {
    WebhookService service = serviceWith(gateway("fake", true));

    assertThatThrownBy(() -> service.handle("fake", "sig", "not json at all"))
        .isInstanceOf(BusinessRuleException.class)
        .hasMessageContaining("invalid-webhook-payload");
  }

  @Test
  void aVerifiedBodyWithoutAnEventIdIsARequestError() {
    WebhookService service = serviceWith(gateway("fake", true));

    assertThatThrownBy(
            () -> service.handle("fake", "sig", "{\"eventType\":\"subscription.cancelled\"}"))
        .isInstanceOf(BusinessRuleException.class)
        .hasMessageContaining("invalid-webhook-payload");
  }

  @Test
  void aVerifiedCallbackIsProcessed() {
    when(events.findByProviderAndEventId("fake", "evt-1")).thenReturn(Optional.empty());
    when(events.saveAndFlush(any())).thenAnswer(invocation -> invocation.getArgument(0));
    when(subscriptions.findById(any())).thenReturn(Optional.empty());
    WebhookService service = serviceWith(gateway("fake", true));

    WebhookService.Outcome outcome = service.handle("fake", "good-signature", body());

    assertThat(outcome.accepted()).isTrue();
    assertThat(outcome.alreadyProcessed()).isFalse();
  }

  private static Class<?> catchType(Runnable action) {
    try {
      action.run();
      return null;
    } catch (RuntimeException e) {
      return e.getClass();
    }
  }
}
