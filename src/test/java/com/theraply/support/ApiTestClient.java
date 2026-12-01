package com.theraply.support;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.theraply.identity.ConsentType;
import java.util.List;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** Helpers for driving the public API in integration tests. */
public class ApiTestClient {

  /** Long enough for the registration rule; obviously synthetic. */
  public static final String PASSWORD = "correct-horse-battery-staple";

  public record Account(UUID userId, String email, String accessToken, String refreshToken) {}

  private final MockMvc mvc;
  private final ObjectMapper mapper;

  public ApiTestClient(MockMvc mvc, ObjectMapper mapper) {
    this.mvc = mvc;
    this.mapper = mapper;
  }

  /** Registers a patient with a unique synthetic address and returns their tokens. */
  public Account registerPatient() throws Exception {
    return register("PATIENT", List.of(ConsentType.TERMS, ConsentType.PRIVACY));
  }

  public Account registerTherapist() throws Exception {
    return register("THERAPIST", List.of(ConsentType.TERMS, ConsentType.PRIVACY));
  }

  public Account register(String role, List<ConsentType> consents) throws Exception {
    String email = "user-" + UUID.randomUUID() + "@example.test";
    String body =
        """
        {"email":"%s","password":"%s","role":"%s","locale":"en","timeZone":"Europe/Paris",
         "country":"FR","dateOfBirth":"1995-05-05","acceptedConsents":[%s]}
        """
            .formatted(
                email,
                PASSWORD,
                role,
                consents.stream()
                    .map(c -> "\"" + c.name() + "\"")
                    .reduce((a, b) -> a + "," + b)
                    .orElse(""));

    MvcResult result =
        mvc.perform(
                post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON).content(body))
            .andReturn();
    if (result.getResponse().getStatus() != 201) {
      throw new IllegalStateException(
          "Registration failed with "
              + result.getResponse().getStatus()
              + ": "
              + result.getResponse().getContentAsString());
    }
    JsonNode tokens = mapper.readTree(result.getResponse().getContentAsString());
    String accessToken = tokens.get("accessToken").asString();
    return new Account(
        subjectOf(accessToken), email, accessToken, tokens.get("refreshToken").asString());
  }

  public String bearer(Account account) {
    return "Bearer " + account.accessToken();
  }

  /** Reads {@code sub} from an unverified token; fine in tests, never in production code. */
  private UUID subjectOf(String jwt) {
    String payload = jwt.split("\\.")[1];
    JsonNode claims = mapper.readTree(java.util.Base64.getUrlDecoder().decode(payload));
    return UUID.fromString(claims.get("sub").asString());
  }
}
