package com.theraply.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.theraply.AbstractIntegrationTest;
import com.theraply.ai.application.AiSettingsService;
import com.theraply.ai.application.InsightDashboardService;
import com.theraply.ai.application.SmartJournalService;
import com.theraply.ai.domain.JournalInsight;
import com.theraply.identity.ConsentType;
import com.theraply.identity.application.ConsentService;
import com.theraply.support.ApiTestClient;
import com.theraply.wellbeing.application.JournalService;
import java.util.Optional;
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
 * The smart journal (section 6.3): opt-in, controlled vocabulary, and a failure that says so.
 *
 * <p>The fake model labels an entry by looking for vocabulary words in it, which is enough to
 * exercise validation, storage and aggregation. It says nothing about whether labelling someone's
 * feelings is a good idea — that is the clinical review the prompt carries a TODO for.
 */
@AutoConfigureMockMvc
class SmartJournalTest extends AbstractIntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;
  @Autowired SmartJournalService smartJournal;
  @Autowired InsightDashboardService dashboard;
  @Autowired AiSettingsService settings;
  @Autowired JournalService journal;
  @Autowired ConsentService consents;
  @Autowired JdbcTemplate jdbc;

  private ApiTestClient api;

  @BeforeEach
  void setUp() {
    api = new ApiTestClient(mvc, mapper);
  }

  private ApiTestClient.Account optedInPatient() throws Exception {
    ApiTestClient.Account account = api.registerPatient();
    consents.grant(account.userId(), ConsentType.AI_PROCESSING);
    settings.update(account.userId(), true, null);
    return account;
  }

  private UUID write(UUID patientId, String body) {
    return journal.write(patientId, "Entry", body, 5, Set.of()).getId();
  }

  @Test
  void anEntryIsLabelledWithVocabularyTermsOnly() throws Exception {
    ApiTestClient.Account patient = optedInPatient();
    UUID entryId = write(patient.userId(), "I was anxious about work and slept badly.");

    JournalInsight insight = smartJournal.analyse(entryId, patient.userId()).orElseThrow();

    assertThat(insight.getStatus()).isEqualTo(JournalInsight.Status.READY);
    assertThat(insight.getEmotions()).extracting(e -> e.getEmotion()).contains("anxious");
    assertThat(insight.getThemes()).contains("work");
    assertThat(insight.getEmotions())
        .allSatisfy(e -> assertThat(e.getIntensity()).isBetween(0d, 1d));
  }

  /** Off by default: opting in is a separate act from consenting to AI processing. */
  @Test
  void nothingIsAnalysedUntilThePatientOptsIn() throws Exception {
    ApiTestClient.Account patient = api.registerPatient();
    consents.grant(patient.userId(), ConsentType.AI_PROCESSING);
    UUID entryId = write(patient.userId(), "I was anxious about work.");

    assertThat(smartJournal.isEnabled(patient.userId())).isFalse();
    assertThat(smartJournal.analyse(entryId, patient.userId())).isEmpty();
  }

  @Test
  void optingInWithoutAiConsentChangesNothing() throws Exception {
    ApiTestClient.Account patient = api.registerPatient();
    settings.update(patient.userId(), true, null);
    UUID entryId = write(patient.userId(), "I was anxious about work.");

    assertThat(smartJournal.analyse(entryId, patient.userId())).isEmpty();
  }

  /** An answer that does not fit the vocabulary is retried once and then marked FAILED. */
  @Test
  void anUnusableAnswerEndsAsFailedRatherThanInvented() throws Exception {
    ApiTestClient.Account patient = optedInPatient();
    UUID entryId = write(patient.userId(), "synthetic-llm-garbage");

    JournalInsight insight = smartJournal.analyse(entryId, patient.userId()).orElseThrow();

    assertThat(insight.getStatus()).isEqualTo(JournalInsight.Status.FAILED);
    assertThat(insight.getFailureCode()).isEqualTo("invalid-response");
    assertThat(insight.getAttempts()).isEqualTo(2);
    assertThat(insight.getEmotions()).isEmpty();
  }

  @Test
  void aModelFailureIsRecordedAsUnavailable() throws Exception {
    ApiTestClient.Account patient = optedInPatient();
    UUID entryId = write(patient.userId(), "synthetic-llm-failure");

    JournalInsight insight = smartJournal.analyse(entryId, patient.userId()).orElseThrow();

    assertThat(insight.getStatus()).isEqualTo(JournalInsight.Status.FAILED);
    assertThat(insight.getFailureCode()).isEqualTo("model-unavailable");
  }

  @Test
  void reanalysingAnEditedEntryReplacesTheOldLabels() throws Exception {
    ApiTestClient.Account patient = optedInPatient();
    UUID entryId = write(patient.userId(), "I was anxious about work.");
    smartJournal.analyse(entryId, patient.userId());

    journal.update(
        entryId, patient.userId(), "Entry", "I felt grateful about family.", 7, Set.of());
    JournalInsight updated = smartJournal.analyse(entryId, patient.userId()).orElseThrow();

    assertThat(updated.getEmotions()).extracting(e -> e.getEmotion()).containsExactly("grateful");
    assertThat(updated.getThemes()).containsExactly("family");
  }

  /** N5: the only free text an insight holds is encrypted at rest. */
  @Test
  void reflectionPromptsAreEncrypted() throws Exception {
    ApiTestClient.Account patient = optedInPatient();
    UUID entryId = write(patient.userId(), "I was anxious about work.");
    smartJournal.analyse(entryId, patient.userId());

    String stored =
        jdbc.queryForObject(
            "select reflection_prompts from ai_insight where entry_id = ?", String.class, entryId);

    assertThat(stored).isNotNull().doesNotContain("What was different");
  }

  /** N3: deleting the entry deletes what was derived from it. */
  @Test
  void deletingTheEntryDeletesItsInsight() throws Exception {
    ApiTestClient.Account patient = optedInPatient();
    UUID entryId = write(patient.userId(), "I was anxious about work.");
    smartJournal.analyse(entryId, patient.userId());

    smartJournal.removeForEntry(entryId);

    assertThat(
            jdbc.queryForObject(
                "select count(*) from ai_insight where entry_id = ?", Long.class, entryId))
        .isZero();
  }

  @Test
  void theWeeklyDashboardCountsWhatTheInsightsSay() throws Exception {
    ApiTestClient.Account patient = optedInPatient();
    smartJournal.analyse(write(patient.userId(), "I was anxious about work."), patient.userId());
    smartJournal.analyse(
        write(patient.userId(), "Anxious again, and tired, about work."), patient.userId());

    var weeks = dashboard.weekly(patient.userId(), 4);

    assertThat(weeks).isNotEmpty();
    var thisWeek = weeks.getFirst();
    assertThat(thisWeek.entriesAnalysed()).isEqualTo(2);
    assertThat(thisWeek.emotions())
        .anySatisfy(
            summary -> {
              assertThat(summary.emotion()).isEqualTo("anxious");
              assertThat(summary.occurrences()).isEqualTo(2);
            });
    assertThat(thisWeek.themes()).anySatisfy(t -> assertThat(t.theme()).isEqualTo("work"));
  }

  /** A theme seen in only one week is not called recurring. */
  @Test
  void oneWeekOfEntriesHasNoRecurringThemes() throws Exception {
    ApiTestClient.Account patient = optedInPatient();
    smartJournal.analyse(write(patient.userId(), "Anxious about work."), patient.userId());

    assertThat(dashboard.recurringThemes(patient.userId(), 8)).isEmpty();
  }

  // --- through the API ---

  @Test
  void aPatientTurnsTheFeatureOnAndReadsTheirOwnInsights() throws Exception {
    ApiTestClient.Account patient = api.registerPatient();
    consents.grant(patient.userId(), ConsentType.AI_PROCESSING);
    String auth = api.bearer(patient);

    mvc.perform(get("/api/v1/ai/settings").header("Authorization", auth))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.smartJournal").value(false))
        .andExpect(jsonPath("$.personalRag").value(true));

    mvc.perform(
            put("/api/v1/ai/settings")
                .header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"smartJournal\":true}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.smartJournal").value(true));

    UUID entryId = write(patient.userId(), "I was anxious about work.");
    smartJournal.analyse(entryId, patient.userId());

    mvc.perform(
            get("/api/v1/ai/journal/entries/{id}/insight", entryId).header("Authorization", auth))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("READY"))
        .andExpect(jsonPath("$.emotions[0].emotion").value("anxious"))
        // Translated text, never the bare message key.
        .andExpect(jsonPath("$.disclaimer").value(startsWith("For reflection")));

    mvc.perform(get("/api/v1/ai/journal/dashboard").header("Authorization", auth))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.weeks[0].entriesAnalysed").value(1));
  }

  @Test
  void anotherPatientsInsightIsNotFound() throws Exception {
    ApiTestClient.Account owner = optedInPatient();
    UUID entryId = write(owner.userId(), "I was anxious about work.");
    smartJournal.analyse(entryId, owner.userId());
    ApiTestClient.Account stranger = api.registerPatient();

    mvc.perform(
            get("/api/v1/ai/journal/entries/{id}/insight", entryId)
                .header("Authorization", api.bearer(stranger)))
        .andExpect(status().isNotFound());
  }

  /** A therapist has no route to an insight at all: it describes an entry they cannot read. */
  @Test
  void aTherapistCannotReachTheAiEndpoints() throws Exception {
    ApiTestClient.Account therapist = api.registerTherapist();

    mvc.perform(get("/api/v1/ai/journal/insights").header("Authorization", api.bearer(therapist)))
        .andExpect(status().isForbidden());
    mvc.perform(
            post("/api/v1/ai/ask")
                .header("Authorization", api.bearer(therapist))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"question\":\"What did my patient write?\"}"))
        .andExpect(status().isForbidden());
  }

  @Test
  void theEntryItselfIsNeverPartOfAnInsightResponse() throws Exception {
    ApiTestClient.Account patient = optedInPatient();
    UUID entryId =
        write(patient.userId(), "I was anxious about work, and the word wibblesprocket is here.");
    Optional<JournalInsight> insight = smartJournal.analyse(entryId, patient.userId());
    assertThat(insight).isPresent();

    String body =
        mvc.perform(
                get("/api/v1/ai/journal/entries/{id}/insight", entryId)
                    .header("Authorization", api.bearer(patient)))
            .andReturn()
            .getResponse()
            .getContentAsString();

    assertThat(body).doesNotContain("wibblesprocket");
  }
}
