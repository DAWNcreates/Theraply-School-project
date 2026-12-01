package com.theraply.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import com.theraply.AbstractIntegrationTest;
import com.theraply.ai.application.AiBudget;
import com.theraply.ai.application.ContentRecommendationService;
import com.theraply.ai.application.IndexingService;
import com.theraply.ai.application.PromptLibrary;
import com.theraply.ai.application.ReindexService;
import com.theraply.content.application.ContentService;
import com.theraply.content.domain.ContentItem;
import com.theraply.identity.ConsentType;
import com.theraply.identity.application.ConsentService;
import com.theraply.support.ApiTestClient;
import com.theraply.wellbeing.application.JournalService;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;

/**
 * The parts of Phase 10 that keep the feature runnable: budgets, prompts, re-indexing after a model
 * change, and semantic library recommendations.
 */
@AutoConfigureMockMvc
class AiOperationsTest extends AbstractIntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;
  @Autowired AiBudget budget;
  @Autowired PromptLibrary prompts;
  @Autowired ReindexService reindex;
  @Autowired IndexingService indexing;
  @Autowired ContentRecommendationService recommendations;
  @Autowired ContentService content;
  @Autowired JournalService journal;
  @Autowired ConsentService consents;
  @Autowired EmbeddingPort embeddings;
  @Autowired VectorIndexPort index;
  @Autowired JdbcTemplate jdbc;

  private ApiTestClient api;

  @BeforeEach
  void setUp() {
    api = new ApiTestClient(mvc, mapper);
  }

  private UUID consentingPatient() throws Exception {
    UUID patientId = api.registerPatient().userId();
    consents.grant(patientId, ConsentType.AI_PROCESSING);
    return patientId;
  }

  // --- prompts ---

  @Test
  void everyPromptHasAnIdAndAVersionThatCanBeRecorded() {
    for (String id : new String[] {"rag-answer", "journal-insight", "safety-classifier"}) {
      PromptLibrary.Prompt prompt = prompts.require(id);
      assertThat(prompt.id()).isEqualTo(id);
      assertThat(prompt.version()).isNotBlank();
      assertThat(prompt.text()).isNotBlank();
    }
  }

  /** A prompt that is asked for and missing is a deployment fault, not a silent default. */
  @Test
  void anUnknownPromptIsAnError() {
    assertThatThrownBy(() -> prompts.require("no-such-prompt"))
        .isInstanceOf(IllegalStateException.class);
  }

  /** N7: a prompt's identity is loggable; its body is not the thing being logged. */
  @Test
  void aPromptsToStringIsItsIdentityOnly() {
    assertThat(prompts.require("rag-answer").toString())
        .isEqualTo("Prompt[id=rag-answer, version=v1]")
        .doesNotContain("Rules you must follow");
  }

  /** Every prompt that touches clinical ground says it has not been reviewed. */
  @Test
  void theClinicalPromptsCarryTheirReviewMarker() {
    assertThat(prompts.require("safety-classifier").text()).contains("TODO(clinical-review)");
    assertThat(prompts.require("journal-insight").text()).contains("TODO(clinical-review)");
  }

  // --- budget ---

  @Test
  void callsAreCountedPerPatientPerPurposePerDay() throws Exception {
    UUID patientId = consentingPatient();

    budget.reserve(patientId, AiPurpose.RAG);
    budget.reserve(patientId, AiPurpose.RAG);
    budget.reserve(patientId, AiPurpose.JOURNAL_INSIGHT);

    assertThat(budget.usedToday(patientId, AiPurpose.RAG)).isEqualTo(2);
    assertThat(budget.usedToday(patientId, AiPurpose.JOURNAL_INSIGHT)).isEqualTo(1);
    assertThat(budget.usedToday(UUID.randomUUID(), AiPurpose.RAG)).isZero();
  }

  @Test
  void theDailyAllowanceIsRefusedOnceItIsSpent() throws Exception {
    UUID patientId = consentingPatient();
    // The configured RAG allowance; spend it, then ask for one more.
    jdbc.update(
        "insert into ai_usage (patient_id, usage_date, purpose, calls) "
            + "values (?, current_date, 'RAG', 100000)",
        patientId);

    assertThatThrownBy(() -> budget.reserve(patientId, AiPurpose.RAG))
        .isInstanceOf(AiBudget.BudgetExhaustedException.class)
        .hasMessageContaining("ai-budget-exhausted");
  }

  /** A call that fails still cost money, so the count survives the caller rolling back. */
  @Test
  void theCountSurvivesAFailedCall() throws Exception {
    UUID patientId = consentingPatient();
    int before = budget.usedToday(patientId, AiPurpose.JOURNAL_INSIGHT);

    try {
      budget.reserve(patientId, AiPurpose.JOURNAL_INSIGHT);
      throw new IllegalStateException("as if the call then failed");
    } catch (IllegalStateException expected) {
      // deliberate
    }

    assertThat(budget.usedToday(patientId, AiPurpose.JOURNAL_INSIGHT)).isEqualTo(before + 1);
  }

  // --- re-indexing ---

  /**
   * Vectors carrying a retired model's name are reported stale. The row is written directly: an
   * entry written through the journal is re-indexed by the event listener, which would race with
   * this and quietly repair what the test is trying to observe.
   */
  @Test
  void excerptsFromAnotherModelAreReportedStale() {
    UUID patientId = UUID.randomUUID();
    jdbc.update(
        """
        insert into ai_chunk (id, patient_id, source_type, source_id, chunk_index, text,
                              source_created_at, embedding_model, dimension, embedding, created_at)
        values (?, ?, 'JOURNAL_ENTRY', ?, 0, 'ciphertext', now(), 'retired-model', 3,
                cast('[0.1,0.2,0.3]' as vector), now())
        """,
        UUID.randomUUID(),
        patientId,
        UUID.randomUUID());

    assertThat(reindex.staleCount()).isPositive();

    ReindexService.Report report = reindex.reindexPatient(patientId);

    // That patient has no entries any more, so re-indexing leaves them with nothing at all.
    assertThat(report.sourcesIndexed()).isZero();
    assertThat(index.countForPatient(patientId)).isZero();
  }

  @Test
  void reindexingAPatientRebuildsTheirExcerptsWithTheCurrentModel() throws Exception {
    UUID patientId = consentingPatient();
    UUID entryId = journal.write(patientId, "Title", "Words about sleep.", 5, Set.of()).getId();
    indexing.indexJournalEntry(entryId, patientId);

    ReindexService.Report report = reindex.reindexPatient(patientId);

    assertThat(report.sourcesIndexed()).isEqualTo(1);
    assertThat(
            index.search(
                patientId,
                embeddings.embed("sleep"),
                embeddings.modelId(),
                java.util.List.of(AiSourceType.values()),
                5,
                0))
        .isNotEmpty();
  }

  @Test
  void reindexingIsAudited() throws Exception {
    UUID patientId = consentingPatient();

    reindex.reindexPatient(patientId);

    Long audited =
        jdbc.queryForObject(
            "select count(*) from audit_event where action = 'AI_REINDEX' and resource_id = ?",
            Long.class,
            patientId.toString());
    assertThat(audited).isPositive();
  }

  // --- content recommendations ---

  @Test
  void theLibraryIsSuggestedFromWhatThePatientHasBeenWritingAbout() throws Exception {
    String marker = "zorblatt";
    ContentItem about =
        content.create(
            UUID.randomUUID(),
            ContentItem.Type.ARTICLE,
            "Sleeping better with " + marker,
            "About " + marker + " and sleep and rest at night.",
            "Body.",
            null,
            "en",
            Set.of("sleep"),
            5,
            null);
    content.publish(about.getId());

    UUID patientId = consentingPatient();
    UUID entryId =
        journal
            .write(
                patientId,
                "Entry",
                marker + " kept me awake; sleep and rest are hard.",
                4,
                Set.of())
            .getId();
    indexing.indexJournalEntry(entryId, patientId);

    var suggestions = recommendations.recommend(patientId, 5);

    assertThat(suggestions).isNotEmpty();
    assertThat(suggestions.getFirst().item().itemId()).isEqualTo(about.getId());
  }

  @Test
  void withoutConsentThereAreNoSuggestions() throws Exception {
    UUID patientId = api.registerPatient().userId();

    assertThat(recommendations.recommend(patientId, 5)).isEmpty();
  }

  @Test
  void withNothingWrittenYetThereAreNoSuggestions() throws Exception {
    assertThat(recommendations.recommend(consentingPatient(), 5)).isEmpty();
  }

  /**
   * The brief asks for a multilingual retrieval fixture. Cross-language retrieval is a property of
   * the embedding model, and the offline fake is purely lexical, so this runs only when a real
   * adapter is configured — it is a check on the chosen model, not on this codebase.
   */
  @Test
  void aRealModelRetrievesAcrossEnglishAndFrench() throws Exception {
    assumeTrue(
        !embeddings.modelId().startsWith("fake-"),
        "Needs a real embedding adapter: theraply.integrations.embeddings=http");

    UUID patientId = consentingPatient();
    UUID entryId =
        journal
            .write(
                patientId,
                "Journal",
                "Je dors mal depuis une semaine et je suis fatigue.",
                4,
                Set.of())
            .getId();
    indexing.indexJournalEntry(entryId, patientId);

    assertThat(
            index.search(
                patientId,
                embeddings.embed("trouble sleeping and tiredness"),
                embeddings.modelId(),
                java.util.List.of(AiSourceType.values()),
                5,
                0.2))
        .isNotEmpty();
  }
}
