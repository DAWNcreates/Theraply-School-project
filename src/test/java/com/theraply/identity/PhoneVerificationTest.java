package com.theraply.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.theraply.AbstractIntegrationTest;
import com.theraply.shared.outbox.DevOutbox;
import com.theraply.support.ApiTestClient;
import com.theraply.support.MutableClock;
import com.theraply.support.TestClockConfiguration;
import java.time.Duration;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.ObjectMapper;

/**
 * Phone verification by one-time code: delivery, expiry, attempt limit and resend cooldown (N8).
 */
@AutoConfigureMockMvc
@Import(TestClockConfiguration.class)
class PhoneVerificationTest extends AbstractIntegrationTest {

  private static final String PHONE = "+33123456789";

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;
  @Autowired MutableClock clock;
  @Autowired DevOutbox outbox;

  private ApiTestClient api;
  private ApiTestClient.Account account;

  @BeforeEach
  void setUp() throws Exception {
    api = new ApiTestClient(mvc, mapper);
    clock.setTo(TestClockConfiguration.START);
    outbox.clear();
    account = api.registerPatient();
    setPhoneNumber(PHONE);
  }

  private void setPhoneNumber(String phone) throws Exception {
    mvc.perform(
            patch("/api/v1/me")
                .header("Authorization", api.bearer(account))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phoneNumber\":\"%s\"}".formatted(phone)))
        .andExpect(status().isOk());
  }

  private ResultActions requestCode() throws Exception {
    return mvc.perform(
        post("/api/v1/me/phone/otp/request").header("Authorization", api.bearer(account)));
  }

  private ResultActions verify(String code) throws Exception {
    return mvc.perform(
        post("/api/v1/me/phone/otp/verify")
            .header("Authorization", api.bearer(account))
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"code\":\"%s\"}".formatted(code)));
  }

  /** The code exists only in the outbox: the API never returns it. */
  private String deliveredCode() {
    return outbox.recent(PHONE, 1).getFirst().body();
  }

  @Test
  void aCodeIsDeliveredOutOfBandAndVerifiesThePhoneNumber() throws Exception {
    requestCode().andExpect(status().isAccepted());

    String code = deliveredCode();
    assertThat(code).matches("\\d{6}");

    verify(code).andExpect(status().isNoContent());
    mvc.perform(get("/api/v1/me").header("Authorization", api.bearer(account)))
        .andExpect(jsonPath("$.phoneVerified").value(true));
  }

  @Test
  void theCodeIsNeverReturnedByTheApi() throws Exception {
    String body = requestCode().andReturn().getResponse().getContentAsString();

    assertThat(body).doesNotContain(deliveredCode());
  }

  @Test
  void aWrongCodeIsRejectedAndTheNumberStaysUnverified() throws Exception {
    requestCode();

    verify("000000")
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("otp-invalid"));
    mvc.perform(get("/api/v1/me").header("Authorization", api.bearer(account)))
        .andExpect(jsonPath("$.phoneVerified").value(false));
  }

  @Test
  void theChallengeIsBurnedAfterTooManyWrongAttempts() throws Exception {
    requestCode();
    String correct = deliveredCode();

    for (int attempt = 0; attempt < 5; attempt++) {
      verify("%06d".formatted(attempt)).andExpect(status().isUnprocessableContent());
    }

    // Even the right code no longer works: a new challenge must be requested.
    verify(correct).andExpect(status().isUnprocessableContent());
  }

  @Test
  void anExpiredCodeIsRejected() throws Exception {
    requestCode();
    String code = deliveredCode();

    clock.advance(Duration.ofMinutes(11));

    verify(code)
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("otp-invalid"));
  }

  @Test
  void aCodeCannotBeRequestedAgainWithinTheCooldown() throws Exception {
    requestCode().andExpect(status().isAccepted());

    requestCode()
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("otp-resend-too-soon"))
        .andExpect(jsonPath("$.retryAfterSeconds").isNumber());

    clock.advance(Duration.ofSeconds(61));
    requestCode().andExpect(status().isAccepted());
  }

  @Test
  void aCodeCannotBeRequestedWithoutAPhoneNumber() throws Exception {
    ApiTestClient.Account other = api.registerPatient();

    mvc.perform(post("/api/v1/me/phone/otp/request").header("Authorization", api.bearer(other)))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("phone-number-missing"));
  }

  @Test
  void changingTheNumberMakesItUnverifiedAgain() throws Exception {
    requestCode();
    verify(deliveredCode()).andExpect(status().isNoContent());

    setPhoneNumber("+33987654321");

    mvc.perform(get("/api/v1/me").header("Authorization", api.bearer(account)))
        .andExpect(jsonPath("$.phoneVerified").value(false));
  }

  @Test
  void aMalformedCodeIsRejectedByValidation() throws Exception {
    requestCode();

    verify("12ab")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("validation"));
  }

  @Test
  void aMalformedPhoneNumberIsRejected() throws Exception {
    mvc.perform(
            patch("/api/v1/me")
                .header("Authorization", api.bearer(account))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phoneNumber\":\"not a phone\"}"))
        .andExpect(status().isBadRequest());
  }
}
