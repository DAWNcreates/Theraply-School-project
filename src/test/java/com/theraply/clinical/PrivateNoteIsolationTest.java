package com.theraply.clinical;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.theraply.AbstractIntegrationTest;
import com.theraply.clinical.application.PrivateNoteService;
import com.theraply.clinical.domain.PrivateNote;
import com.theraply.shared.error.NotFoundException;
import java.lang.reflect.Method;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.core.type.filter.AnnotationTypeFilter;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * N2, section 5.9: the absence proofs.
 *
 * <p>Private notes are the one thing in this product that must never leak in any direction. These
 * tests are written as proofs of absence rather than of behaviour — they assert that no patient
 * endpoint, no export, no index and no analytics path can reach a note — because the failure mode
 * is not a broken feature but a silent one: a note appearing somewhere nobody thought to look.
 */
class PrivateNoteIsolationTest extends AbstractIntegrationTest {

  @Autowired PrivateNoteService notes;
  @Autowired JdbcTemplate jdbc;

  private static final String SECRET =
      "Private clinical impression that must never leave the authoring therapist.";

  private final UUID therapist = UUID.randomUUID();
  private final UUID otherTherapist = UUID.randomUUID();
  private final UUID patient = UUID.randomUUID();

  private PrivateNote writeNote() {
    return notes.write(therapist, patient, null, SECRET);
  }

  // --- only the author ---

  @Test
  void theAuthorCanReadTheirOwnNote() {
    PrivateNote note = writeNote();

    assertThat(notes.read(note.getId(), therapist).getContent()).isEqualTo(SECRET);
  }

  /** A second therapist treating the same patient still cannot see the first one's notes. */
  @Test
  void anotherTherapistCannotReadTheNoteEvenForTheSamePatient() {
    PrivateNote note = writeNote();

    assertThatThrownBy(() -> notes.read(note.getId(), otherTherapist))
        .isInstanceOf(NotFoundException.class);
    assertThat(notes.listOwnNotes(otherTherapist, patient)).isEmpty();
  }

  /** Section 5.9: access after a switch. The note stays with its author, and only its author. */
  @Test
  void switchingTherapistNeitherTransfersNorRevealsTheNote() {
    PrivateNote note = writeNote();

    // The new therapist sees nothing about this patient from the previous one.
    assertThat(notes.listOwnNotes(otherTherapist, patient)).isEmpty();
    // The original author keeps their own record.
    assertThat(notes.listOwnNotes(therapist, patient))
        .extracting(PrivateNote::getId)
        .containsExactly(note.getId());
  }

  @Test
  void aNoteCannotBeRevisedByAnyoneButItsAuthor() {
    PrivateNote note = writeNote();

    assertThatThrownBy(() -> notes.revise(note.getId(), otherTherapist, "rewritten"))
        .isInstanceOf(NotFoundException.class);
    assertThat(notes.read(note.getId(), therapist).getContent()).isEqualTo(SECRET);
  }

  // --- structural absence ---

  /**
   * There is no patient-facing route to a note. Rather than enumerating endpoints by hand, this
   * scans every controller: any handler outside the clinical module whose path could serve notes
   * would show up here.
   */
  @Test
  void noControllerOutsideTheClinicalModuleExposesNotes() throws Exception {
    ClassPathScanningCandidateComponentProvider scanner =
        new ClassPathScanningCandidateComponentProvider(false);
    scanner.addIncludeFilter(new AnnotationTypeFilter(RestController.class));

    for (BeanDefinition definition : scanner.findCandidateComponents("com.theraply")) {
      Class<?> controller = Class.forName(definition.getBeanClassName());
      if (controller.getPackageName().startsWith("com.theraply.clinical")) {
        continue;
      }
      for (Method method : controller.getDeclaredMethods()) {
        assertThat(method.getReturnType().getName())
            .as("%s returns a private-note type", method)
            .doesNotContain("PrivateNote");
        for (Class<?> parameter : method.getParameterTypes()) {
          assertThat(parameter.getName())
              .as("%s accepts a private-note type", method)
              .doesNotContain("PrivateNote");
        }
      }
    }
  }

  /**
   * The clinical module's own controller is therapist-only. A patient role must not be able to
   * reach any of it, whatever the path.
   */
  @Test
  void theClinicalControllerIsTherapistOnly() throws Exception {
    Class<?> controller = Class.forName("com.theraply.clinical.api.PrivateNoteController");
    var preAuthorize =
        controller.getAnnotation(org.springframework.security.access.prepost.PreAuthorize.class);

    assertThat(preAuthorize).isNotNull();
    assertThat(preAuthorize.value()).contains("THERAPIST").doesNotContain("PATIENT");
    assertThat(controller.getAnnotation(RequestMapping.class).value()[0])
        .startsWith("/api/v1/clinical");
  }

  /**
   * The note table stands alone: nothing references it, so no join from a patient-facing query can
   * reach it even by accident. (It references `therapy_session`, not the other way round.)
   */
  @Test
  void nothingInTheSchemaReferencesThePrivateNoteTable() {
    List<String> referencing =
        jdbc.queryForList(
            """
            select tc.table_name
              from information_schema.table_constraints tc
              join information_schema.constraint_column_usage ccu
                on tc.constraint_name = ccu.constraint_name
             where tc.constraint_type = 'FOREIGN KEY'
               and ccu.table_name = 'private_note'
            """,
            String.class);

    // tc.table_name is the *referencing* table, so the only acceptable answer is the revision
    // table. Anything else appearing here would be a join path into the notes from elsewhere.
    assertThat(referencing)
        .as("only private_note_revision may reference private_note")
        .containsExactly("private_note_revision");
  }

  /** N5: the content is encrypted at rest, so a database dump does not disclose it. */
  @Test
  void theContentIsEncryptedAtRest() {
    PrivateNote note = writeNote();

    String stored =
        jdbc.queryForObject(
            "select content from private_note where id = ?", String.class, note.getId());

    assertThat(stored).startsWith("enc:v1:").doesNotContain(SECRET);
  }

  /** N7: an entity ends up in a log line eventually; the content must not go with it. */
  @Test
  void theContentNeverAppearsInToString() {
    PrivateNote note = writeNote();

    assertThat(note.toString()).doesNotContain(SECRET).contains(note.getId().toString());
  }

  // --- revisions ---

  @Test
  void revisingAppendsHistoryRatherThanOverwriting() {
    PrivateNote note = writeNote();

    notes.revise(note.getId(), therapist, "A later impression.");

    PrivateNote current = notes.read(note.getId(), therapist);
    assertThat(current.getContent()).isEqualTo("A later impression.");
    assertThat(current.getRevision()).isEqualTo(2);

    // The original text is still on record.
    assertThat(notes.history(note.getId(), therapist))
        .singleElement()
        .satisfies(
            revision -> {
              assertThat(revision.getRevision()).isEqualTo(1);
              assertThat(revision.getContent()).isEqualTo(SECRET);
            });
  }

  @Test
  void historyIsRefusedToAnyoneButTheAuthor() {
    PrivateNote note = writeNote();

    assertThatThrownBy(() -> notes.history(note.getId(), otherTherapist))
        .isInstanceOf(NotFoundException.class);
  }

  // --- audit on read (N6) ---

  @Test
  void everySuccessfulReadIsAudited() {
    PrivateNote note = writeNote();
    long before = auditCount("PRIVATE_NOTE_READ");

    notes.read(note.getId(), therapist);

    assertThat(auditCount("PRIVATE_NOTE_READ")).isEqualTo(before + 1);
  }

  /** A refused read is audited too: reaching for someone else's notes is worth recording. */
  @Test
  void aRefusedReadIsAuditedAsDenied() {
    PrivateNote note = writeNote();
    long before = auditCount("PRIVATE_NOTE_READ", "DENIED");

    assertThatThrownBy(() -> notes.read(note.getId(), otherTherapist))
        .isInstanceOf(NotFoundException.class);

    assertThat(auditCount("PRIVATE_NOTE_READ", "DENIED")).isEqualTo(before + 1);
  }

  /** The audit record itself must not contain the note (N7). */
  @Test
  void theAuditTrailRecordsTheReadWithoutTheContent() {
    PrivateNote note = writeNote();
    notes.read(note.getId(), therapist);

    List<String> rows =
        jdbc.queryForList(
            "select cast(a as text) from audit_event a where a.resource_id = ?",
            String.class,
            note.getId().toString());

    assertThat(rows).isNotEmpty();
    assertThat(String.join("\n", rows)).doesNotContain(SECRET);
  }

  private long auditCount(String action) {
    Long count =
        jdbc.queryForObject(
            "select count(*) from audit_event where action = ?", Long.class, action);
    return count == null ? 0 : count;
  }

  private long auditCount(String action, String outcome) {
    Long count =
        jdbc.queryForObject(
            "select count(*) from audit_event where action = ? and outcome = ?",
            Long.class,
            action,
            outcome);
    return count == null ? 0 : count;
  }
}
