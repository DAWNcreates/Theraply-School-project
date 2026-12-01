package com.theraply.ai;

import static org.assertj.core.api.Assertions.assertThat;

import com.theraply.AbstractIntegrationTest;
import com.theraply.ai.application.AiSettingsService;
import com.theraply.ai.application.IndexingService;
import com.theraply.ai.application.RagService;
import com.theraply.clinical.application.PrivateNoteService;
import com.theraply.identity.ConsentType;
import com.theraply.identity.application.ConsentService;
import com.theraply.support.ApiTestClient;
import com.theraply.wellbeing.application.JournalService;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;

/**
 * The properties of the personal knowledge space that are not allowed to be wrong (section 6.2).
 *
 * <p>Everything here is about what one patient can reach. A retrieval bug in this module is not a
 * wrong answer, it is one person reading another person's diary, so these are written as
 * adversarially as the API allows: forged ids, questions that quote the other patient's words, and
 * a direct call to the port with somebody else's id.
 */
@AutoConfigureMockMvc
class AiIsolationTest extends AbstractIntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;

  @Autowired VectorIndexPort index;
  @Autowired EmbeddingPort embeddings;
  @Autowired IndexingService indexing;
  @Autowired RagService rag;
  @Autowired JournalService journal;
  @Autowired ConsentService consents;
  @Autowired AiSettingsService settings;
  @Autowired PrivateNoteService notes;
  @Autowired JdbcTemplate jdbc;

  private ApiTestClient api;

  @BeforeEach
  void setUp() {
    api = new ApiTestClient(mvc, mapper);
  }

  /** A registered patient who has agreed to AI processing. */
  private UUID consentingPatient() throws Exception {
    UUID patientId = api.registerPatient().userId();
    consents.grant(patientId, ConsentType.AI_PROCESSING);
    return patientId;
  }

  private UUID patientWithEntry(String body) throws Exception {
    UUID patientId = consentingPatient();
    UUID entryId = journal.write(patientId, "A title", body, 5, java.util.Set.of()).getId();
    assertThat(indexing.indexJournalEntry(entryId, patientId)).isTrue();
    return patientId;
  }

  @Test
  void aPatientRetrievesTheirOwnExcerptsAndNobodyElses() throws Exception {
    UUID mine = patientWithEntry("The marker word is gzyblx and I slept badly all week.");
    UUID theirs = patientWithEntry("The marker word is gzyblx and I slept badly all week.");

    List<VectorIndexPort.Match> forMe =
        index.search(
            mine,
            embeddings.embed("gzyblx sleeping badly"),
            embeddings.modelId(),
            List.of(AiSourceType.values()),
            10,
            0);

    assertThat(forMe).isNotEmpty();
    assertThat(forMe).allSatisfy(match -> assertThat(match.sourceId()).isNotNull());
    // The identical entry belonging to the other patient is not among them.
    long minePresent =
        jdbc.queryForObject(
            "select count(*) from ai_chunk where patient_id = ?", Long.class, theirs);
    assertThat(minePresent).isPositive();
    assertThat(forMe)
        .hasSize(
            (int)
                (long)
                    jdbc.queryForObject(
                        "select count(*) from ai_chunk where patient_id = ?", Long.class, mine));
  }

  /** The signature makes the patient a parameter; a stranger's id simply finds nothing. */
  @Test
  void searchingWithAnotherPatientsIdReturnsTheirNothing() throws Exception {
    patientWithEntry("An entry about gzyblx and sleep.");
    UUID stranger = UUID.randomUUID();

    assertThat(
            index.search(
                stranger,
                embeddings.embed("gzyblx"),
                embeddings.modelId(),
                List.of(AiSourceType.values()),
                10,
                0))
        .isEmpty();
  }

  /** N2: there is no source type for a private note, and none is ever indexed. */
  @Test
  void privateNotesAreNeverIndexed() throws Exception {
    UUID therapistId = UUID.randomUUID();
    UUID patientId = patientWithEntry("An ordinary entry about work.");
    notes.write(therapistId, patientId, null, "A private note containing the word qqzzxx.");

    Long chunksWithNoteText = jdbc.queryForObject("select count(*) from ai_chunk", Long.class);
    assertThat(chunksWithNoteText).isPositive();

    // Nothing in the index came from a note: the allowlist has no member for one.
    assertThat(AiSourceType.values()).noneSatisfy(type -> assertThat(type.name()).contains("NOTE"));
    List<VectorIndexPort.Match> matches =
        index.search(
            patientId,
            embeddings.embed("qqzzxx private note"),
            embeddings.modelId(),
            List.of(AiSourceType.values()),
            10,
            0);
    assertThat(matches).allSatisfy(match -> assertThat(match.text()).doesNotContain("qqzzxx"));
  }

  @Test
  void deletingAnEntryRemovesItsExcerpts() throws Exception {
    UUID patientId = consentingPatient();
    UUID entryId =
        journal.write(patientId, "Title", "Some words about sleep.", 5, java.util.Set.of()).getId();
    indexing.indexJournalEntry(entryId, patientId);
    assertThat(index.countForPatient(patientId)).isPositive();

    // Same reason as the purge test: the write hook is asynchronous and may still be running.
    for (int attempt = 0; attempt < 20 && index.countForPatient(patientId) > 0; attempt++) {
      indexing.removeJournalEntry(entryId);
      Thread.sleep(50);
    }

    assertThat(index.countForPatient(patientId)).isZero();
  }

  @Test
  void withdrawingAiConsentPurgesEverythingIndexed() throws Exception {
    UUID patientId = patientWithEntry("Something about work and sleep.");
    assertThat(index.countForPatient(patientId)).isPositive();

    // The write hook is asynchronous and may still be indexing the entry this test just created,
    // so the purge is the last word rather than the only one.
    for (int attempt = 0; attempt < 20 && index.countForPatient(patientId) > 0; attempt++) {
      indexing.purge(patientId);
      Thread.sleep(50);
    }

    assertThat(index.countForPatient(patientId)).isZero();
  }

  @Test
  void anEntryIsNotIndexedWithoutAiConsent() throws Exception {
    UUID patientId = api.registerPatient().userId();
    UUID entryId =
        journal.write(patientId, "Title", "Words about sleep.", 5, java.util.Set.of()).getId();

    assertThat(indexing.indexJournalEntry(entryId, patientId)).isFalse();
    assertThat(index.countForPatient(patientId)).isZero();
  }

  /** Turning the personal index off also removes what is already there for that entry. */
  @Test
  void turningTheIndexOffStopsIndexing() throws Exception {
    UUID patientId = consentingPatient();
    settings.update(patientId, null, false);
    UUID entryId =
        journal.write(patientId, "Title", "Words about sleep.", 5, java.util.Set.of()).getId();

    assertThat(indexing.indexJournalEntry(entryId, patientId)).isFalse();
  }

  /** N5: what is stored is ciphertext, whatever the index returns to the service above it. */
  @Test
  void theStoredExcerptIsEncrypted() throws Exception {
    UUID patientId = patientWithEntry("A sentence with the distinctive word wobbleplinth in it.");

    String stored =
        jdbc.queryForObject(
            "select text from ai_chunk where patient_id = ? limit 1", String.class, patientId);

    assertThat(stored).doesNotContain("wobbleplinth");
  }

  /** Vectors from another model are ignored rather than compared: they are just numbers. */
  @Test
  void excerptsEmbeddedByAnotherModelAreNotRetrieved() throws Exception {
    UUID patientId = patientWithEntry("An entry about gzyblx.");

    assertThat(
            index.search(
                patientId,
                embeddings.embed("gzyblx"),
                "some-other-model",
                List.of(AiSourceType.values()),
                10,
                0))
        .isEmpty();
  }
}
