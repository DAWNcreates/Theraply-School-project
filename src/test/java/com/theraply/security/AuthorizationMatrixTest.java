package com.theraply.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.theraply.AbstractIntegrationTest;
import com.theraply.identity.infra.jwt.AccessTokenIssuer;
import com.theraply.shared.security.Role;
import com.theraply.support.ApiTestClient;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import tools.jackson.databind.ObjectMapper;

/**
 * N1: the role x endpoint matrix. Every protected endpoint is exercised anonymously (must be 401)
 * and with each role (must not be 401, and must be 403 exactly where the rule says so).
 *
 * <p>Grows with every phase. {@code EndpointRuleCoverageTest} separately guarantees that no
 * endpoint ships without a declared rule.
 */
@AutoConfigureMockMvc
class AuthorizationMatrixTest extends AbstractIntegrationTest {

  /**
   * @param allowedRoles roles that must NOT be refused; every other role must get 403
   */
  record Endpoint(HttpMethod method, String path, String body, List<Role> allowedRoles) {

    @Override
    public String toString() {
      return method + " " + path;
    }
  }

  private static final List<Role> EVERY_ROLE = List.of(Role.PATIENT, Role.THERAPIST, Role.ADMIN);

  /**
   * A well-formed id that belongs to nothing. Endpoints taking a path id must still answer on
   * authorization grounds first: an allowed role gets 404, a disallowed one gets 403.
   */
  private static final List<Role> ADMIN = List.of(Role.ADMIN);

  private static final String SOME_ID = "11111111-1111-1111-1111-111111111111";

  static Stream<Endpoint> protectedEndpoints() {
    return Stream.of(
        new Endpoint(HttpMethod.GET, "/api/v1/me", null, EVERY_ROLE),
        new Endpoint(HttpMethod.PATCH, "/api/v1/me", "{\"country\":\"FR\"}", EVERY_ROLE),
        new Endpoint(HttpMethod.GET, "/api/v1/me/consents", null, EVERY_ROLE),
        new Endpoint(
            HttpMethod.POST, "/api/v1/me/consents", "{\"type\":\"AI_PROCESSING\"}", EVERY_ROLE),
        new Endpoint(HttpMethod.DELETE, "/api/v1/me/consents/AI_PROCESSING", null, EVERY_ROLE),
        new Endpoint(HttpMethod.GET, "/api/v1/me/preferences", null, EVERY_ROLE),
        new Endpoint(
            HttpMethod.PUT,
            "/api/v1/me/preferences",
            "{\"preferences\":[{\"type\":\"SESSION_REMINDER\",\"channel\":\"EMAIL\",\"enabled\":false}]}",
            EVERY_ROLE),
        new Endpoint(HttpMethod.POST, "/api/v1/me/phone/otp/request", null, EVERY_ROLE),
        new Endpoint(
            HttpMethod.POST, "/api/v1/me/phone/otp/verify", "{\"code\":\"123456\"}", EVERY_ROLE),
        // Care: choosing a therapist and changing what is shared are the patient's decisions;
        // either party may end the relationship.
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/care/relationships",
            "{\"therapistId\":\"" + SOME_ID + "\",\"scopes\":[]}",
            List.of(Role.PATIENT)),
        new Endpoint(
            HttpMethod.GET,
            "/api/v1/care/relationships/me",
            null,
            List.of(Role.PATIENT, Role.THERAPIST)),
        new Endpoint(
            HttpMethod.PUT,
            "/api/v1/care/relationships/" + SOME_ID + "/scopes",
            "{\"scopes\":[\"INTAKE\"]}",
            List.of(Role.PATIENT)),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/care/relationships/" + SOME_ID + "/end",
            "{}",
            List.of(Role.PATIENT, Role.THERAPIST)),
        // Matching is about one patient's own profile; nobody else has a reason to see a run.
        new Endpoint(HttpMethod.POST, "/api/v1/matching/runs", "{}", List.of(Role.PATIENT)),
        new Endpoint(
            HttpMethod.GET, "/api/v1/matching/runs/" + SOME_ID, null, List.of(Role.PATIENT)),
        new Endpoint(
            HttpMethod.POST, "/api/v1/matching/change-requests", "{}", List.of(Role.PATIENT)),
        new Endpoint(
            HttpMethod.GET, "/api/v1/matching/change-requests", null, List.of(Role.PATIENT)),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/matching/change-requests/" + SOME_ID + "/select",
            "{\"therapistId\":\"" + SOME_ID + "\"}",
            List.of(Role.PATIENT)),
        new Endpoint(
            HttpMethod.DELETE,
            "/api/v1/matching/change-requests/" + SOME_ID,
            null,
            List.of(Role.PATIENT)),
        // Scheduling: patients book, therapists publish availability and record outcomes.
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/appointments",
            "{\"therapistId\":\""
                + SOME_ID
                + "\",\"startsAt\":\"2030-01-01T10:00:00Z\","
                + "\"format\":\"VIDEO\"}",
            List.of(Role.PATIENT)),
        new Endpoint(
            HttpMethod.GET, "/api/v1/appointments", null, List.of(Role.PATIENT, Role.THERAPIST)),
        new Endpoint(
            HttpMethod.GET,
            "/api/v1/appointments/" + SOME_ID,
            null,
            List.of(Role.PATIENT, Role.THERAPIST)),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/appointments/" + SOME_ID + "/cancel",
            "{}",
            List.of(Role.PATIENT, Role.THERAPIST)),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/appointments/" + SOME_ID + "/reschedule",
            "{\"startsAt\":\"2030-01-01T10:00:00Z\"}",
            List.of(Role.PATIENT, Role.THERAPIST)),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/appointments/" + SOME_ID + "/confirm",
            null,
            List.of(Role.THERAPIST)),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/appointments/" + SOME_ID + "/outcome",
            "{\"outcome\":\"COMPLETED\"}",
            List.of(Role.THERAPIST)),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/appointments/series",
            "{\"therapistId\":\""
                + SOME_ID
                + "\",\"frequency\":\"WEEKLY\","
                + "\"startDate\":\"2030-01-01\",\"localTime\":\"10:00:00\","
                + "\"format\":\"VIDEO\",\"occurrences\":2}",
            List.of(Role.PATIENT)),
        new Endpoint(
            HttpMethod.GET, "/api/v1/therapists/me/availability", null, List.of(Role.THERAPIST)),
        new Endpoint(
            HttpMethod.PUT,
            "/api/v1/therapists/me/availability",
            "{\"rules\":[]}",
            List.of(Role.THERAPIST)),
        new Endpoint(
            HttpMethod.GET,
            "/api/v1/therapists/me/availability/exceptions",
            null,
            List.of(Role.THERAPIST)),
        new Endpoint(
            HttpMethod.GET, "/api/v1/therapists/me/booking-policy", null, List.of(Role.THERAPIST)),
        // Issuing a calendar URL is for whoever is signed in; the feed itself is public by design.
        new Endpoint(HttpMethod.POST, "/api/v1/me/calendar/feed", null, EVERY_ROLE),
        new Endpoint(HttpMethod.DELETE, "/api/v1/me/calendar/feed", null, EVERY_ROLE),
        // Messaging: both parties of a care relationship, nobody else.
        new Endpoint(
            HttpMethod.GET, "/api/v1/conversations", null, List.of(Role.PATIENT, Role.THERAPIST)),
        new Endpoint(
            HttpMethod.GET,
            "/api/v1/conversations/" + SOME_ID + "/messages",
            null,
            List.of(Role.PATIENT, Role.THERAPIST)),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/conversations/" + SOME_ID + "/messages",
            "{\"messageId\":\"" + SOME_ID + "\",\"type\":\"TEXT\",\"body\":\"hello\"}",
            List.of(Role.PATIENT, Role.THERAPIST)),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/conversations/" + SOME_ID + "/read",
            null,
            List.of(Role.PATIENT, Role.THERAPIST)),
        new Endpoint(
            HttpMethod.GET,
            "/api/v1/conversations/" + SOME_ID + "/search?q=hello",
            null,
            List.of(Role.PATIENT, Role.THERAPIST)),
        new Endpoint(
            HttpMethod.GET,
            "/api/v1/attachments/" + SOME_ID,
            null,
            List.of(Role.PATIENT, Role.THERAPIST)),
        new Endpoint(
            HttpMethod.GET,
            "/api/v1/attachments/" + SOME_ID + "/content",
            null,
            List.of(Role.PATIENT, Role.THERAPIST)),
        // Notifications are for whoever is signed in; the recipient comes from the token.
        new Endpoint(HttpMethod.GET, "/api/v1/notifications", null, EVERY_ROLE),
        new Endpoint(HttpMethod.GET, "/api/v1/notifications/unread-count", null, EVERY_ROLE),
        new Endpoint(
            HttpMethod.POST, "/api/v1/notifications/" + SOME_ID + "/read", null, EVERY_ROLE),
        new Endpoint(HttpMethod.POST, "/api/v1/notifications/read-all", null, EVERY_ROLE),
        // Sessions: both participants; ending and wrap-up are the therapist's.
        new Endpoint(
            HttpMethod.GET, "/api/v1/sessions", null, List.of(Role.PATIENT, Role.THERAPIST)),
        new Endpoint(
            HttpMethod.GET,
            "/api/v1/sessions/" + SOME_ID,
            null,
            List.of(Role.PATIENT, Role.THERAPIST)),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/sessions/" + SOME_ID + "/join",
            null,
            List.of(Role.PATIENT, Role.THERAPIST)),
        new Endpoint(
            HttpMethod.POST, "/api/v1/sessions/" + SOME_ID + "/end", null, List.of(Role.THERAPIST)),
        new Endpoint(
            HttpMethod.PUT,
            "/api/v1/sessions/" + SOME_ID + "/summary",
            "{\"content\":\"a summary\"}",
            List.of(Role.THERAPIST)),
        new Endpoint(
            HttpMethod.GET,
            "/api/v1/sessions/" + SOME_ID + "/summary",
            null,
            List.of(Role.PATIENT, Role.THERAPIST)),
        new Endpoint(
            HttpMethod.GET,
            "/api/v1/sessions/" + SOME_ID + "/wrap-up",
            null,
            List.of(Role.THERAPIST)),
        new Endpoint(
            HttpMethod.GET, "/api/v1/sessions/wrap-ups/outstanding", null, List.of(Role.THERAPIST)),
        // N2: the whole clinical tree is the authoring therapist's and nobody else's.
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/clinical/patients/" + SOME_ID + "/notes",
            "{\"content\":\"a note\"}",
            List.of(Role.THERAPIST)),
        new Endpoint(
            HttpMethod.GET,
            "/api/v1/clinical/patients/" + SOME_ID + "/notes",
            null,
            List.of(Role.THERAPIST)),
        new Endpoint(
            HttpMethod.GET, "/api/v1/clinical/notes/" + SOME_ID, null, List.of(Role.THERAPIST)),
        new Endpoint(
            HttpMethod.PUT,
            "/api/v1/clinical/notes/" + SOME_ID,
            "{\"content\":\"revised\"}",
            List.of(Role.THERAPIST)),
        new Endpoint(
            HttpMethod.GET,
            "/api/v1/clinical/notes/" + SOME_ID + "/revisions",
            null,
            List.of(Role.THERAPIST)),
        // Reviews: anyone may read, patients write, administrators moderate.
        new Endpoint(
            HttpMethod.GET, "/api/v1/therapists/" + SOME_ID + "/reviews", null, EVERY_ROLE),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/therapists/" + SOME_ID + "/reviews",
            "{\"rating\":5,\"comment\":\"good\"}",
            List.of(Role.PATIENT)),
        new Endpoint(
            HttpMethod.GET, "/api/v1/therapists/reviews/mine", null, List.of(Role.PATIENT)),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/therapists/reviews/" + SOME_ID + "/hide",
            "{\"reason\":\"abuse\"}",
            List.of(Role.ADMIN)),
        // Wellbeing: the patient writes, the therapist reads through a scope.
        new Endpoint(HttpMethod.GET, "/api/v1/journal/entries", null, List.of(Role.PATIENT)),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/journal/entries",
            "{\"body\":\"a thought\"}",
            List.of(Role.PATIENT)),
        new Endpoint(
            HttpMethod.GET,
            "/api/v1/journal/entries/" + SOME_ID,
            null,
            List.of(Role.PATIENT, Role.THERAPIST)),
        new Endpoint(
            HttpMethod.GET,
            "/api/v1/journal/patients/" + SOME_ID + "/shared",
            null,
            List.of(Role.THERAPIST)),
        new Endpoint(HttpMethod.GET, "/api/v1/journal/shares", null, List.of(Role.PATIENT)),
        new Endpoint(HttpMethod.POST, "/api/v1/checkins", "{\"mood\":5}", List.of(Role.PATIENT)),
        new Endpoint(
            HttpMethod.GET,
            "/api/v1/patients/" + SOME_ID + "/checkins",
            null,
            List.of(Role.PATIENT, Role.THERAPIST)),
        new Endpoint(
            HttpMethod.POST, "/api/v1/goals", "{\"title\":\"a goal\"}", List.of(Role.PATIENT)),
        new Endpoint(
            HttpMethod.GET,
            "/api/v1/patients/" + SOME_ID + "/goals",
            null,
            List.of(Role.PATIENT, Role.THERAPIST)),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/goals/" + SOME_ID + "/reviews",
            "{\"comment\":\"well done\"}",
            List.of(Role.THERAPIST)),
        new Endpoint(
            HttpMethod.GET,
            "/api/v1/worksheets/templates",
            null,
            List.of(Role.PATIENT, Role.THERAPIST)),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/worksheets/assignments",
            "{\"patientId\":\"" + SOME_ID + "\",\"templateId\":\"" + SOME_ID + "\"}",
            List.of(Role.THERAPIST)),
        new Endpoint(
            HttpMethod.GET,
            "/api/v1/worksheets/assignments",
            null,
            List.of(Role.PATIENT, Role.THERAPIST)),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/worksheets/assignments/" + SOME_ID + "/submit",
            "{\"answers\":{}}",
            List.of(Role.PATIENT)),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/worksheets/assignments/" + SOME_ID + "/review",
            "{\"comment\":\"good work\"}",
            List.of(Role.THERAPIST)),
        // The therapist workspace is theirs alone.
        new Endpoint(HttpMethod.GET, "/api/v1/workspace/dashboard", null, List.of(Role.THERAPIST)),
        new Endpoint(HttpMethod.GET, "/api/v1/workspace/patients", null, List.of(Role.THERAPIST)),
        new Endpoint(
            HttpMethod.GET, "/api/v1/workspace/patients/" + SOME_ID, null, List.of(Role.THERAPIST)),
        // Content: anyone signed in reads; administrators author.
        new Endpoint(HttpMethod.GET, "/api/v1/content", null, EVERY_ROLE),
        new Endpoint(HttpMethod.GET, "/api/v1/content/" + SOME_ID, null, EVERY_ROLE),
        new Endpoint(HttpMethod.GET, "/api/v1/content/recommended", null, List.of(Role.PATIENT)),
        new Endpoint(HttpMethod.GET, "/api/v1/content/progress", null, EVERY_ROLE),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/content/admin/items",
            "{\"type\":\"ARTICLE\",\"title\":\"t\",\"language\":\"en\"}",
            List.of(Role.ADMIN)),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/content/admin/items/" + SOME_ID + "/publish",
            null,
            List.of(Role.ADMIN)),
        // Billing: every signed-in user manages their own; session payment is the patient's.
        new Endpoint(HttpMethod.GET, "/api/v1/billing/plans", null, EVERY_ROLE),
        new Endpoint(HttpMethod.GET, "/api/v1/billing/entitlements", null, EVERY_ROLE),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/billing/subscriptions",
            "{\"planId\":\"" + SOME_ID + "\"}",
            EVERY_ROLE),
        new Endpoint(HttpMethod.GET, "/api/v1/billing/subscriptions", null, EVERY_ROLE),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/billing/subscriptions/" + SOME_ID + "/cancel",
            null,
            EVERY_ROLE),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/billing/payments/session",
            "{\"appointmentId\":\"" + SOME_ID + "\",\"amountMinor\":100,\"currency\":\"EUR\"}",
            List.of(Role.PATIENT)),
        new Endpoint(HttpMethod.GET, "/api/v1/billing/payments", null, EVERY_ROLE),
        new Endpoint(HttpMethod.GET, "/api/v1/billing/invoices", null, EVERY_ROLE),
        // Anyone signed in can report; only administrators work the queues (section 5.16).
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/reports",
            "{\"targetType\":\"USER\",\"targetId\":\"" + SOME_ID + "\",\"reasonCode\":\"SPAM\"}",
            EVERY_ROLE),
        new Endpoint(HttpMethod.GET, "/api/v1/admin/moderation/cases", null, ADMIN),
        new Endpoint(HttpMethod.GET, "/api/v1/admin/moderation/cases/" + SOME_ID, null, ADMIN),
        new Endpoint(
            HttpMethod.GET, "/api/v1/admin/moderation/cases/" + SOME_ID + "/timeline", null, ADMIN),
        new Endpoint(
            HttpMethod.POST, "/api/v1/admin/moderation/cases/" + SOME_ID + "/assign", null, ADMIN),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/admin/moderation/cases/" + SOME_ID + "/content",
            "{\"reason\":\"A reason long enough\"}",
            ADMIN),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/admin/moderation/cases/" + SOME_ID + "/resolve",
            "{\"action\":\"DISMISS\"}",
            ADMIN),
        new Endpoint(HttpMethod.GET, "/api/v1/admin/safety/incidents", null, ADMIN),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/admin/safety/incidents/" + SOME_ID + "/acknowledge",
            null,
            ADMIN),
        new Endpoint(
            HttpMethod.POST, "/api/v1/admin/safety/incidents/" + SOME_ID + "/review", null, ADMIN),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/admin/safety/incidents/" + SOME_ID + "/resolve",
            "{\"resolutionCode\":\"FOLLOWED_UP\"}",
            ADMIN),
        new Endpoint(HttpMethod.GET, "/api/v1/admin/safety/resources", null, ADMIN),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/admin/safety/resources",
            "{\"country\":\"FR\",\"language\":\"fr\",\"type\":\"HOTLINE\","
                + "\"name\":\"Matrix\",\"contact\":\"TEST\"}",
            ADMIN),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/admin/safety/resources/" + SOME_ID + "/verify",
            "{\"verifiedBy\":\"Matrix\"}",
            ADMIN),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/admin/safety/resources/" + SOME_ID + "/deactivate",
            null,
            ADMIN),
        // The AI features are the patient's own; a therapist has no route to them at all.
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/ai/ask",
            "{\"question\":\"What did I write?\"}",
            List.of(Role.PATIENT)),
        new Endpoint(HttpMethod.GET, "/api/v1/ai/settings", null, List.of(Role.PATIENT)),
        new Endpoint(
            HttpMethod.PUT,
            "/api/v1/ai/settings",
            "{\"smartJournal\":false}",
            List.of(Role.PATIENT)),
        new Endpoint(HttpMethod.GET, "/api/v1/ai/journal/insights", null, List.of(Role.PATIENT)),
        new Endpoint(
            HttpMethod.GET,
            "/api/v1/ai/journal/entries/" + SOME_ID + "/insight",
            null,
            List.of(Role.PATIENT)),
        new Endpoint(HttpMethod.GET, "/api/v1/ai/journal/dashboard", null, List.of(Role.PATIENT)),
        new Endpoint(
            HttpMethod.GET, "/api/v1/ai/content/recommendations", null, List.of(Role.PATIENT)),
        new Endpoint(HttpMethod.GET, "/api/v1/admin/ai/index", null, ADMIN),
        new Endpoint(HttpMethod.POST, "/api/v1/admin/ai/index/reindex", null, ADMIN),
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/admin/ai/index/patients/" + SOME_ID + "/reindex",
            null,
            ADMIN),
        // A subject access request is answered to the subject: any signed-in account, their own
        // data, no administrator route.
        new Endpoint(HttpMethod.GET, "/api/v1/me/export", null, EVERY_ROLE),
        new Endpoint(HttpMethod.GET, "/api/v1/me/privacy-requests", null, EVERY_ROLE),
        new Endpoint(
            HttpMethod.DELETE,
            "/api/v1/me/account",
            "{\"confirmation\":\"not the phrase\"}",
            EVERY_ROLE),
        new Endpoint(HttpMethod.GET, "/api/v1/admin/analytics/overview", null, ADMIN),
        new Endpoint(
            HttpMethod.GET,
            "/api/v1/admin/analytics/timeseries?from=2026-01-01&to=2026-01-02",
            null,
            ADMIN),
        new Endpoint(HttpMethod.GET, "/api/v1/admin/analytics/retention", null, ADMIN),
        new Endpoint(
            HttpMethod.POST, "/api/v1/admin/analytics/snapshot?date=2026-01-01", null, ADMIN),
        new Endpoint(HttpMethod.GET, "/api/v1/admin/users", null, ADMIN),
        new Endpoint(HttpMethod.GET, "/api/v1/admin/users/" + SOME_ID, null, ADMIN),
        new Endpoint(HttpMethod.POST, "/api/v1/admin/users/" + SOME_ID + "/suspend", null, ADMIN),
        new Endpoint(
            HttpMethod.POST, "/api/v1/admin/users/" + SOME_ID + "/reactivate", null, ADMIN),
        // Operational endpoints are administrators only.
        new Endpoint(HttpMethod.GET, "/actuator/metrics", null, List.of(Role.ADMIN)));
  }

  static Stream<Endpoint> publicEndpoints() {
    return Stream.of(
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/auth/login",
            "{\"email\":\"a@example.test\",\"password\":\"x\"}",
            List.of()),
        new Endpoint(
            HttpMethod.POST, "/api/v1/auth/refresh", "{\"refreshToken\":\"x\"}", List.of()),
        new Endpoint(HttpMethod.POST, "/api/v1/auth/logout", "{\"refreshToken\":\"x\"}", List.of()),
        new Endpoint(HttpMethod.GET, "/actuator/health", null, List.of()),
        new Endpoint(HttpMethod.GET, "/v3/api-docs", null, List.of()),
        new Endpoint(HttpMethod.GET, "/api/v1/reference", null, List.of()),
        new Endpoint(HttpMethod.GET, "/api/v1/reference/concerns", null, List.of()),
        // Crisis resources must be reachable by someone who cannot sign in (section 6.4).
        new Endpoint(HttpMethod.GET, "/api/v1/safety/resources", null, List.of()),
        // A calendar client cannot authenticate; the random token in the URL is the credential.
        new Endpoint(
            HttpMethod.GET, "/api/v1/calendar/not-a-real-token-value.ics", null, List.of()),
        // A payment gateway cannot present a bearer token; replay-safe by event id.
        new Endpoint(
            HttpMethod.POST,
            "/api/v1/billing/webhooks/fake",
            "{\"eventId\":\"evt-matrix\",\"eventType\":\"noop\",\"data\":{}}",
            List.of()));
  }

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;
  @Autowired AccessTokenIssuer accessTokens;

  private ApiTestClient api;

  @BeforeEach
  void setUp() {
    api = new ApiTestClient(mvc, mapper);
  }

  private MockHttpServletRequestBuilder request(Endpoint endpoint) {
    MockHttpServletRequestBuilder builder =
        MockMvcRequestBuilders.request(endpoint.method(), endpoint.path());
    if (endpoint.body() != null) {
      builder.contentType(MediaType.APPLICATION_JSON).content(endpoint.body());
    }
    return builder;
  }

  private String tokenFor(Role role) throws Exception {
    return switch (role) {
      case PATIENT -> api.bearer(api.registerPatient());
      case THERAPIST -> api.bearer(api.registerTherapist());
      // Admins are never self-registered, so a signed token is minted directly for the matrix.
      case ADMIN -> "Bearer " + accessTokens.issue(UUID.randomUUID(), Role.ADMIN).value();
    };
  }

  @ParameterizedTest(name = "anonymous cannot reach {0}")
  @MethodSource("protectedEndpoints")
  void anonymousCallersAreRefused(Endpoint endpoint) throws Exception {
    mvc.perform(request(endpoint)).andExpect(status().isUnauthorized());
  }

  @ParameterizedTest(name = "roles are enforced on {0}")
  @MethodSource("protectedEndpoints")
  void onlyAllowedRolesGetThrough(Endpoint endpoint) throws Exception {
    for (Role role : EVERY_ROLE) {
      int actual =
          mvc.perform(request(endpoint).header("Authorization", tokenFor(role)))
              .andReturn()
              .getResponse()
              .getStatus();

      if (endpoint.allowedRoles().contains(role)) {
        assertThat(actual).as("%s as %s must not be refused", endpoint, role).isNotIn(401, 403);
      } else {
        assertThat(actual).as("%s as %s must be forbidden", endpoint, role).isEqualTo(403);
      }
    }
  }

  @ParameterizedTest(name = "{0} is reachable anonymously")
  @MethodSource("publicEndpoints")
  void publicEndpointsDoNotRequireAuthentication(Endpoint endpoint) throws Exception {
    var response = mvc.perform(request(endpoint)).andReturn().getResponse();

    // These endpoints may still answer 401 on their own merits (wrong password, dead refresh
    // token). What must never appear is the filter chain's "authentication required".
    if (response.getStatus() == 401) {
      assertThat(mapper.readTree(response.getContentAsString()).get("code").asString())
          .as("%s must not require authentication", endpoint)
          .isNotEqualTo("unauthenticated");
    }
    assertThat(response.getStatus()).as("%s must not be forbidden", endpoint).isNotEqualTo(403);
  }

  @Test
  void aTokenOnlyEverGrantsAccessToItsOwnSubjectsData() throws Exception {
    ApiTestClient.Account alice = api.registerPatient();
    ApiTestClient.Account bob = api.registerPatient();

    String aliceSees =
        mvc.perform(
                MockMvcRequestBuilders.get("/api/v1/me").header("Authorization", api.bearer(alice)))
            .andReturn()
            .getResponse()
            .getContentAsString();

    // There is no id in the path to tamper with: identity comes from the token only.
    assertThat(aliceSees)
        .contains(alice.userId().toString())
        .doesNotContain(bob.userId().toString());
  }
}
