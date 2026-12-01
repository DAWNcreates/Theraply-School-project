package com.theraply.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.theraply.AbstractIntegrationTest;
import com.theraply.ai.VectorIndexPort;
import com.theraply.ai.application.IndexingService;
import com.theraply.clinical.application.PrivateNoteService;
import com.theraply.identity.application.PrivacyService;
import com.theraply.identity.infra.jwt.AccessTokenIssuer;
import com.theraply.shared.security.Role;
import com.theraply.support.ApiTestClient;
import com.theraply.support.CareFixtures;
import com.theraply.wellbeing.application.JournalService;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;

/**
 * Export and erasure (N12).
 *
 * <p>Two properties matter more than the rest and are tested hardest: an export contains everything
 * the person wrote and <em>nothing their therapist wrote privately</em> (N2), and an erasure
 * actually removes the writing, the vectors and the uploaded files rather than hiding them behind a
 * status flag.
 */
@AutoConfigureMockMvc
class PrivacyRightsTest extends AbstractIntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;
  @Autowired AccessTokenIssuer accessTokens;
  @Autowired PrivacyService privacy;
  @Autowired JournalService journal;
  @Autowired PrivateNoteService notes;
  @Autowired IndexingService indexing;
  @Autowired VectorIndexPort index;
  @Autowired JdbcTemplate jdbc;

  private CareFixtures fixtures;
  private ApiTestClient api;
  private String adminAuth;

  @BeforeEach
  void setUp() {
    adminAuth = "Bearer " + accessTokens.issue(UUID.randomUUID(), Role.ADMIN).value();
    fixtures = new CareFixtures(mvc, mapper, adminAuth);
    api = fixtures.api();
  }

  private record Pair(ApiTestClient.Account patient, ApiTestClient.Account therapist) {}

  /**
   * A patient in care, with a journal entry, a message and a therapist's private note about them.
   */
  private Pair patientInCare(String journalText, String messageText, String noteText)
      throws Exception {
    ApiTestClient.Account therapist = fixtures.verifiedTherapist();
    ApiTestClient.Account patient = fixtures.onboardedPatient();
    fixtures.selectTherapist(patient, therapist);
    UUID conversationId = fixtures.conversationOf(patient);

    fixtures.grantConsent(api.bearer(patient), "AI_PROCESSING");
    UUID entryId = journal.write(patient.userId(), "My entry", journalText, 5, Set.of()).getId();
    indexing.indexJournalEntry(entryId, patient.userId());
    fixtures.send(patient, conversationId, messageText);
    notes.write(therapist.userId(), patient.userId(), null, noteText);

    return new Pair(patient, therapist);
  }

  // --- export ---

  @Test
  void anExportContainsThePersonsOwnWritingAndTheirConversations() throws Exception {
    Pair pair = patientInCare("Sleeping better this week", "Hello from the patient", "Private.");

    String body =
        mvc.perform(get("/api/v1/me/export").header("Authorization", api.bearer(pair.patient())))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.sections.account").isArray())
            .andReturn()
            .getResponse()
            .getContentAsString();

    assertThat(body)
        .contains("Sleeping better this week")
        .contains("Hello from the patient")
        .contains("careRelationship")
        .contains("accessEvent");
  }

  /** N2: the note exists, the therapist can read it, and it is not in the patient's export. */
  @Test
  void anExportNeverContainsAPrivateTherapistNote() throws Exception {
    String secret = "A private clinical observation, marker quixzor.";
    Pair pair = patientInCare("An ordinary entry", "An ordinary message", secret);

    PrivacyService.Export export = privacy.export(pair.patient().userId());

    assertThat(
            export.sections().values().stream()
                .flatMap(java.util.List::stream)
                .map(Object::toString))
        .noneMatch(row -> row.contains("quixzor"));
    // And the export says so, rather than leaving the person to wonder.
    assertThat(export.notIncluded()).anySatisfy(line -> assertThat(line).contains("Private notes"));
  }

  /** Writing a private note is an audited access to the patient's record, and they can see it. */
  @Test
  void anExportTellsThePersonWhoAccessedTheirData() throws Exception {
    Pair pair = patientInCare("An entry", "A message", "A note");

    PrivacyService.Export export = privacy.export(pair.patient().userId());

    assertThat(export.sections().get("accessLog"))
        .isNotEmpty()
        .anySatisfy(row -> assertThat(row).containsKey("actorRole"));
    // Who, when and what kind of access — never the content that was accessed.
    assertThat(export.sections().get("accessLog"))
        .allSatisfy(row -> assertThat(row).doesNotContainKey("actorId"));
  }

  @Test
  void anExportIsRecordedWithoutStoringWhatWasExported() throws Exception {
    Pair pair = patientInCare("Marker frobsnatch in the journal", "A message", "A note");

    privacy.export(pair.patient().userId());

    Long requests =
        jdbc.queryForObject(
            "select count(*) from privacy_request where user_id = ? and kind = 'EXPORT'",
            Long.class,
            pair.patient().userId());
    assertThat(requests).isEqualTo(1);
    Long leaked =
        jdbc.queryForObject(
            "select count(*) from privacy_request where cast(summary as text) like '%frobsnatch%'",
            Long.class);
    assertThat(leaked).isZero();

    Long audited =
        jdbc.queryForObject(
            "select count(*) from audit_event where action = 'DATA_EXPORTED' and resource_id = ?",
            Long.class,
            pair.patient().userId().toString());
    assertThat(audited).isEqualTo(1);
  }

  @Test
  void oneAccountCannotExportAnother() throws Exception {
    Pair pair = patientInCare("Marker wintermute", "A message", "A note");
    ApiTestClient.Account stranger = fixtures.onboardedPatient();

    String body =
        mvc.perform(get("/api/v1/me/export").header("Authorization", api.bearer(stranger)))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();

    assertThat(body).doesNotContain("wintermute");
    assertThat(body).doesNotContain(pair.patient().userId().toString());
  }

  // --- erasure ---

  @Test
  void erasureRemovesTheWritingTheVectorsAndTheAccountIdentifiers() throws Exception {
    Pair pair = patientInCare("Marker zelphine in my journal", "A message I sent", "A note");
    UUID patientId = pair.patient().userId();
    assertThat(index.countForPatient(patientId)).isPositive();

    mvc.perform(
            delete("/api/v1/me/account")
                .header("Authorization", api.bearer(pair.patient()))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"confirmation\":\"ERASE MY ACCOUNT\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.removed").isMap())
        .andExpect(jsonPath("$.retained").isArray());

    assertThat(
            jdbc.queryForObject(
                "select count(*) from journal_entry where patient_id = ?", Long.class, patientId))
        .isZero();
    assertThat(index.countForPatient(patientId)).isZero();
    assertThat(
            jdbc.queryForObject(
                "select count(*) from ai_insight where patient_id = ?", Long.class, patientId))
        .isZero();

    String email =
        jdbc.queryForObject("select email from users where id = ?", String.class, patientId);
    String status =
        jdbc.queryForObject("select status from users where id = ?", String.class, patientId);
    assertThat(email).endsWith("@erased.invalid");
    assertThat(status).isEqualTo("DELETED");
  }

  /** The person's own messages are redacted; the therapist's side of the conversation is theirs. */
  @Test
  void erasureRedactsTheirMessagesAndLeavesTheTherapistsOwnWords() throws Exception {
    Pair pair = patientInCare("An entry", "Something the patient said", "A note");
    UUID conversationId = fixtures.conversationOf(pair.therapist());
    fixtures.send(pair.therapist(), conversationId, "Something the therapist said");

    privacy.erase(pair.patient().userId());

    Long patientWords =
        jdbc.queryForObject(
            "select count(*) from message where body like '%Something the patient said%'",
            Long.class);
    Long therapistWords =
        jdbc.queryForObject(
            "select count(*) from message where body like '%Something the therapist said%'",
            Long.class);
    Long redacted =
        jdbc.queryForObject(
            "select count(*) from message where sender_id = ? and redacted_at is not null",
            Long.class,
            pair.patient().userId());

    assertThat(patientWords).isZero();
    assertThat(therapistWords).isEqualTo(1);
    assertThat(redacted).isPositive();
  }

  /** N6: the access log survives erasure, because a log the subject can delete is not a log. */
  @Test
  void erasureLeavesTheAccessLogIntactAndSaysSo() throws Exception {
    Pair pair = patientInCare("An entry", "A message", "A note");
    Long before =
        jdbc.queryForObject(
            "select count(*) from audit_event where subject_patient_id = ?",
            Long.class,
            pair.patient().userId());

    PrivacyService.ErasureReport report = privacy.erase(pair.patient().userId());

    Long after =
        jdbc.queryForObject(
            "select count(*) from audit_event where subject_patient_id = ?",
            Long.class,
            pair.patient().userId());
    assertThat(after).isGreaterThanOrEqualTo(before);
    assertThat(report.retained()).anySatisfy(line -> assertThat(line).contains("access log"));
  }

  /** N2 again: erasing a patient does not reach into their therapist's clinical record. */
  @Test
  void erasureDoesNotDeleteTheTherapistsPrivateNotes() throws Exception {
    Pair pair = patientInCare("An entry", "A message", "A clinical note");
    Long before =
        jdbc.queryForObject(
            "select count(*) from private_note where patient_id = ?",
            Long.class,
            pair.patient().userId());
    assertThat(before).isEqualTo(1);

    privacy.erase(pair.patient().userId());

    assertThat(
            jdbc.queryForObject(
                "select count(*) from private_note where patient_id = ?",
                Long.class,
                pair.patient().userId()))
        .isEqualTo(1);
  }

  @Test
  void anErasedAccountCannotSignInOrBeErasedTwice() throws Exception {
    Pair pair = patientInCare("An entry", "A message", "A note");
    privacy.erase(pair.patient().userId());

    mvc.perform(
            post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"email\":\"%s\",\"password\":\"%s\"}"
                        .formatted(pair.patient().email(), ApiTestClient.PASSWORD)))
        .andExpect(status().isUnauthorized());

    org.assertj.core.api.Assertions.assertThatThrownBy(() -> privacy.erase(pair.patient().userId()))
        .isInstanceOf(com.theraply.shared.error.BusinessRuleException.class)
        .hasMessageContaining("account-already-erased");
  }

  @Test
  void anErasedAccountsAccessTokenStopsWorkingAtOnce() throws Exception {
    Pair pair = patientInCare("An entry", "A message", "A note");
    String token = api.bearer(pair.patient());
    privacy.erase(pair.patient().userId());

    mvc.perform(get("/api/v1/me").header("Authorization", token))
        .andExpect(status().isUnauthorized());
    mvc.perform(
            post("/api/v1/journal/entries")
                .header("Authorization", token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"body\":\"after erasure\"}"))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void erasureRequiresTheExactConfirmationPhrase() throws Exception {
    Pair pair = patientInCare("An entry", "A message", "A note");

    mvc.perform(
            delete("/api/v1/me/account")
                .header("Authorization", api.bearer(pair.patient()))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"confirmation\":\"yes please\"}"))
        .andExpect(status().isBadRequest());

    assertThat(
            jdbc.queryForObject(
                "select status from users where id = ?", String.class, pair.patient().userId()))
        .isNotEqualTo("DELETED");
  }

  @Test
  void aPersonCanSeeTheirOwnRequests() throws Exception {
    Pair pair = patientInCare("An entry", "A message", "A note");
    privacy.export(pair.patient().userId());

    mvc.perform(
            get("/api/v1/me/privacy-requests").header("Authorization", api.bearer(pair.patient())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[0].kind").value("EXPORT"))
        .andExpect(jsonPath("$[0].status").value("COMPLETED"));
  }
}
