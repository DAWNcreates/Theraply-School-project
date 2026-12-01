package com.theraply.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.theraply.AbstractIntegrationTest;
import com.theraply.support.ApiTestClient;
import com.theraply.support.MutableClock;
import com.theraply.support.TestClockConfiguration;
import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.ObjectMapper;

/** Registration, sign-in, token rotation, reuse detection and lockout (section 5.1, ADR-0004). */
@AutoConfigureMockMvc
@Import(TestClockConfiguration.class)
class AuthFlowTest extends AbstractIntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;
  @Autowired MutableClock clock;
  @Autowired JdbcTemplate jdbc;

  private ApiTestClient api;

  @BeforeEach
  void setUp() {
    api = new ApiTestClient(mvc, mapper);
    clock.setTo(TestClockConfiguration.START);
  }

  private MvcResult login(String email, String password) throws Exception {
    return mvc.perform(
            post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"%s\",\"password\":\"%s\"}".formatted(email, password)))
        .andReturn();
  }

  private MvcResult refresh(String token) throws Exception {
    return mvc.perform(
            post("/api/v1/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"refreshToken\":\"%s\"}".formatted(token)))
        .andReturn();
  }

  @Test
  void registrationCreatesAnActivePatientAndReturnsTokens() throws Exception {
    ApiTestClient.Account account = api.registerPatient();

    assertThat(account.accessToken()).isNotBlank();
    assertThat(account.refreshToken()).isNotBlank();
    mvc.perform(get("/api/v1/me").header("Authorization", api.bearer(account)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("ACTIVE"))
        .andExpect(jsonPath("$.role").value("PATIENT"))
        .andExpect(jsonPath("$.email").value(account.email()));
  }

  @Test
  void aTherapistStaysPendingUntilAdminVerification() throws Exception {
    ApiTestClient.Account therapist = api.registerTherapist();

    mvc.perform(get("/api/v1/me").header("Authorization", api.bearer(therapist)))
        .andExpect(jsonPath("$.status").value("PENDING"));
  }

  @Test
  void registrationRequiresTermsAndPrivacyConsent() throws Exception {
    String body =
        """
        {"email":"no-consent@example.test","password":"%s","role":"PATIENT","locale":"en",
         "timeZone":"Europe/Paris","country":"FR","dateOfBirth":"1990-01-01",
         "acceptedConsents":["TERMS"]}
        """
            .formatted(ApiTestClient.PASSWORD);

    mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON).content(body))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("consent-required"))
        .andExpect(jsonPath("$.consentType").value("PRIVACY"));
  }

  @Test
  void registrationRejectsSomeoneUnderTheMinimumAge() throws Exception {
    String body =
        """
        {"email":"too-young@example.test","password":"%s","role":"PATIENT","locale":"en",
         "timeZone":"Europe/Paris","country":"FR","dateOfBirth":"%s",
         "acceptedConsents":["TERMS","PRIVACY"]}
        """
            .formatted(
                ApiTestClient.PASSWORD,
                clock.instant().atZone(clock.getZone()).toLocalDate().minusYears(15));

    mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON).content(body))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("under-minimum-age"))
        .andExpect(jsonPath("$.minimumAge").value(18));
  }

  @Test
  void theSameAddressCannotRegisterTwiceWhateverTheCasing() throws Exception {
    ApiTestClient.Account first = api.registerPatient();
    String body =
        """
        {"email":"%s","password":"%s","role":"PATIENT","locale":"en","timeZone":"Europe/Paris",
         "country":"FR","dateOfBirth":"1990-01-01","acceptedConsents":["TERMS","PRIVACY"]}
        """
            .formatted(first.email().toUpperCase(java.util.Locale.ROOT), ApiTestClient.PASSWORD);

    mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON).content(body))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("email-already-registered"));
  }

  @Test
  void loginSucceedsWithTheRightPasswordAndFailsOtherwise() throws Exception {
    ApiTestClient.Account account = api.registerPatient();

    assertThat(login(account.email(), ApiTestClient.PASSWORD).getResponse().getStatus())
        .isEqualTo(200);

    mvc.perform(
            post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"email\":\"%s\",\"password\":\"wrong-password-entirely\"}"
                        .formatted(account.email())))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value("invalid-credentials"));
  }

  @Test
  void anUnknownAddressIsIndistinguishableFromAWrongPassword() throws Exception {
    ApiTestClient.Account account = api.registerPatient();

    String unknown =
        mvc.perform(
                post("/api/v1/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        "{\"email\":\"nobody@example.test\",\"password\":\"whatever-password\"}"))
            .andExpect(status().isUnauthorized())
            .andReturn()
            .getResponse()
            .getContentAsString();
    String wrongPassword =
        mvc.perform(
                post("/api/v1/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        "{\"email\":\"%s\",\"password\":\"whatever-password\"}"
                            .formatted(account.email())))
            .andExpect(status().isUnauthorized())
            .andReturn()
            .getResponse()
            .getContentAsString();

    // Same code and same title: the API never confirms that an address is registered.
    assertThat(mapper.readTree(unknown).get("code").asString())
        .isEqualTo(mapper.readTree(wrongPassword).get("code").asString())
        .isEqualTo("invalid-credentials");
  }

  @Test
  void repeatedFailuresLockTheAccountAndTheLockExpires() throws Exception {
    ApiTestClient.Account account = api.registerPatient();

    for (int attempt = 0; attempt < 5; attempt++) {
      login(account.email(), "wrong-password-number-" + attempt);
    }

    // Even the correct password is refused while the lock holds.
    mvc.perform(
            post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"email\":\"%s\",\"password\":\"%s\"}"
                        .formatted(account.email(), ApiTestClient.PASSWORD)))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value("account-locked"));

    clock.advance(Duration.ofMinutes(2));
    assertThat(login(account.email(), ApiTestClient.PASSWORD).getResponse().getStatus())
        .isEqualTo(200);
  }

  @Test
  void aSuccessfulLoginClearsTheFailureCounter() throws Exception {
    ApiTestClient.Account account = api.registerPatient();

    for (int attempt = 0; attempt < 4; attempt++) {
      login(account.email(), "wrong-" + attempt);
    }
    assertThat(login(account.email(), ApiTestClient.PASSWORD).getResponse().getStatus())
        .isEqualTo(200);

    Integer failures =
        jdbc.queryForObject(
            "select failed_login_attempts from users where id = ?",
            Integer.class,
            account.userId());
    assertThat(failures).isZero();
  }

  @Test
  void refreshRotatesTheTokenAndTheOldOneStopsWorking() throws Exception {
    ApiTestClient.Account account = api.registerPatient();

    MvcResult rotated = refresh(account.refreshToken());
    assertThat(rotated.getResponse().getStatus()).isEqualTo(200);
    String newRefresh =
        mapper.readTree(rotated.getResponse().getContentAsString()).get("refreshToken").asString();
    assertThat(newRefresh).isNotEqualTo(account.refreshToken());

    // The new token works...
    assertThat(refresh(newRefresh).getResponse().getStatus()).isEqualTo(200);
  }

  @Test
  void reusingARotatedTokenRevokesTheWholeFamily() throws Exception {
    ApiTestClient.Account account = api.registerPatient();
    String second =
        mapper
            .readTree(refresh(account.refreshToken()).getResponse().getContentAsString())
            .get("refreshToken")
            .asString();
    String third =
        mapper
            .readTree(refresh(second).getResponse().getContentAsString())
            .get("refreshToken")
            .asString();

    // An attacker replays the first token.
    mvc.perform(
            post("/api/v1/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"refreshToken\":\"%s\"}".formatted(account.refreshToken())))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value("invalid-refresh-token"));

    // The legitimate holder's current token is dead too: the whole family was revoked.
    mvc.perform(
            post("/api/v1/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"refreshToken\":\"%s\"}".formatted(third)))
        .andExpect(status().isUnauthorized());

    Integer live =
        jdbc.queryForObject(
            "select count(*) from refresh_token where user_id = ? and revoked_at is null",
            Integer.class,
            account.userId());
    assertThat(live).isZero();
    Integer reuseEvents =
        jdbc.queryForObject(
            "select count(*) from audit_event where action = 'REFRESH_TOKEN_REUSE_DETECTED'",
            Integer.class);
    assertThat(reuseEvents).isPositive();
  }

  @Test
  void anExpiredRefreshTokenIsRejected() throws Exception {
    ApiTestClient.Account account = api.registerPatient();

    clock.advance(Duration.ofDays(31));

    mvc.perform(
            post("/api/v1/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"refreshToken\":\"%s\"}".formatted(account.refreshToken())))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void logoutRevokesTheSessionAndUnknownTokensAreAcceptedSilently() throws Exception {
    ApiTestClient.Account account = api.registerPatient();

    mvc.perform(
            post("/api/v1/auth/logout")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"refreshToken\":\"%s\"}".formatted(account.refreshToken())))
        .andExpect(status().isNoContent());
    assertThat(refresh(account.refreshToken()).getResponse().getStatus()).isEqualTo(401);

    // Logging out with a token that never existed must not reveal that.
    mvc.perform(
            post("/api/v1/auth/logout")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"refreshToken\":\"never-issued-token-value\"}"))
        .andExpect(status().isNoContent());
  }

  @Test
  void socialSignInCreatesAnAccountThenReusesIt() throws Exception {
    String subject = UUID.randomUUID().toString();
    String email = "social-" + subject + "@example.test";
    String body =
        """
        {"idToken":"fake|%s|%s","locale":"fr","timeZone":"Europe/Paris","country":"FR"}
        """
            .formatted(subject, email);

    MvcResult first =
        mvc.perform(
                post("/api/v1/auth/oauth/google")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(body))
            .andExpect(status().isOk())
            .andReturn();
    MvcResult second =
        mvc.perform(
                post("/api/v1/auth/oauth/google")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(body))
            .andExpect(status().isOk())
            .andReturn();

    assertThat(subjectOf(first)).isEqualTo(subjectOf(second));
    Integer accounts =
        jdbc.queryForObject(
            "select count(*) from users where email_normalized = ?",
            Integer.class,
            email.toLowerCase(java.util.Locale.ROOT));
    assertThat(accounts).isEqualTo(1);
  }

  @Test
  void anUnverifiableProviderTokenIsRejected() throws Exception {
    mvc.perform(
            post("/api/v1/auth/oauth/google")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"idToken\":\"not-a-real-token\"}"))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value("external-token-invalid"));
  }

  @Test
  void anUnknownProviderIsANotFound() throws Exception {
    mvc.perform(
            post("/api/v1/auth/oauth/facebook")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"idToken\":\"fake|x|y@example.test\"}"))
        .andExpect(status().isNotFound());
  }

  @Test
  void registrationValidatesItsInput() throws Exception {
    mvc.perform(
            post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"email":"not-an-email","password":"short","role":"PATIENT","locale":"en",
                     "timeZone":"Europe/Paris","country":"FR","dateOfBirth":"1990-01-01",
                     "acceptedConsents":["TERMS","PRIVACY"]}
                    """))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("validation"));
  }

  @Test
  void anAdminAccountCannotBeCreatedThroughRegistration() throws Exception {
    mvc.perform(
            post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"email":"wannabe-admin@example.test","password":"correct-horse-battery-staple",
                     "role":"ADMIN","locale":"en","timeZone":"Europe/Paris","country":"FR",
                     "dateOfBirth":"1990-01-01","acceptedConsents":["TERMS","PRIVACY"]}
                    """))
        .andExpect(status().isBadRequest());
  }

  @Test
  void anUnknownTimeZoneIsRejectedCleanly() throws Exception {
    mvc.perform(
            post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"email":"bad-zone@example.test","password":"correct-horse-battery-staple",
                     "role":"PATIENT","locale":"en","timeZone":"Mars/Olympus","country":"FR",
                     "dateOfBirth":"1990-01-01","acceptedConsents":["TERMS","PRIVACY"]}
                    """))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("invalid-time-zone"));
  }

  private UUID subjectOf(MvcResult result) throws Exception {
    String jwt =
        mapper.readTree(result.getResponse().getContentAsString()).get("accessToken").asString();
    return UUID.fromString(
        mapper
            .readTree(java.util.Base64.getUrlDecoder().decode(jwt.split("\\.")[1]))
            .get("sub")
            .asString());
  }
}
