package com.theraply.clinical.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.clinical.PrivateNoteWritten;
import com.theraply.clinical.domain.PrivateNote;
import com.theraply.clinical.domain.PrivateNoteRevision;
import com.theraply.clinical.infra.PrivateNoteRepository;
import com.theraply.clinical.infra.PrivateNoteRevisionRepository;
import com.theraply.shared.error.NotFoundException;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Private therapist notes (section 5.9, N2).
 *
 * <p>Three rules hold throughout, and the tests in {@code PrivateNoteIsolationTest} exist to prove
 * they still do:
 *
 * <ul>
 *   <li><b>Only the author.</b> Every method takes the therapist's id from the token and passes it
 *       into the query, so a note that is not theirs is not found rather than found-and-refused.
 *   <li><b>Every read is audited.</b> Including reads that return nothing, because an attempt to
 *       read someone else's notes is exactly what an audit log is for.
 *   <li><b>Edits append.</b> The previous text becomes a revision before the note changes.
 * </ul>
 *
 * <p>Access survives a change of therapist: a note belongs to the person who wrote it, and the
 * patient moving to someone else neither transfers it nor deletes it. Retention beyond that is
 * {@code TODO(legal-review)} — see {@code docs/OPEN_QUESTIONS.md} #6.
 */
@Service
public class PrivateNoteService {

  private final PrivateNoteRepository notes;
  private final PrivateNoteRevisionRepository revisions;
  private final AuditService audit;
  private final ApplicationEventPublisher events;
  private final Clock clock;

  PrivateNoteService(
      PrivateNoteRepository notes,
      PrivateNoteRevisionRepository revisions,
      AuditService audit,
      ApplicationEventPublisher events,
      Clock clock) {
    this.notes = notes;
    this.revisions = revisions;
    this.audit = audit;
    this.events = events;
    this.clock = clock;
  }

  @Transactional
  public PrivateNote write(UUID therapistId, UUID patientId, UUID sessionId, String content) {
    Instant now = clock.instant();
    PrivateNote note = notes.save(new PrivateNote(therapistId, patientId, sessionId, content, now));

    record("PRIVATE_NOTE_CREATED", note.getId(), patientId, AuditOutcome.SUCCESS);
    // Identifiers only: the wrap-up checklist needs to know a note exists, never what it says.
    events.publishEvent(
        new PrivateNoteWritten(note.getId(), therapistId, patientId, sessionId, now));
    return note;
  }

  /**
   * Reads one note. Audited whether or not it was found: a miss is either a typo or someone
   * reaching for a note that is not theirs, and both are worth a record (N6).
   */
  @Transactional
  public PrivateNote read(UUID noteId, UUID therapistId) {
    return notes
        .findOwnNote(noteId, therapistId)
        .map(
            note -> {
              record("PRIVATE_NOTE_READ", noteId, note.getPatientId(), AuditOutcome.SUCCESS);
              return note;
            })
        .orElseThrow(
            () -> {
              record("PRIVATE_NOTE_READ", noteId, null, AuditOutcome.DENIED);
              return new NotFoundException();
            });
  }

  /** Every note this therapist wrote about this patient. Audited as one read. */
  @Transactional
  public List<PrivateNote> listOwnNotes(UUID therapistId, UUID patientId) {
    List<PrivateNote> found = notes.findOwnNotesAbout(therapistId, patientId);
    record("PRIVATE_NOTE_LIST_READ", patientId, patientId, AuditOutcome.SUCCESS);
    return found;
  }

  /** Appends a revision, then updates the note. */
  @Transactional
  public PrivateNote revise(UUID noteId, UUID therapistId, String content) {
    PrivateNote note = notes.findOwnNote(noteId, therapistId).orElseThrow(NotFoundException::new);
    Instant now = clock.instant();

    // The previous text is preserved before it is replaced, never after.
    revisions.save(
        new PrivateNoteRevision(note.getId(), note.getRevision(), note.getContent(), now));
    note.revise(content, now);

    record("PRIVATE_NOTE_REVISED", noteId, note.getPatientId(), AuditOutcome.SUCCESS);
    return notes.save(note);
  }

  @Transactional
  public List<PrivateNoteRevision> history(UUID noteId, UUID therapistId) {
    // Ownership is checked through the note before any revision is returned.
    notes.findOwnNote(noteId, therapistId).orElseThrow(NotFoundException::new);
    record("PRIVATE_NOTE_HISTORY_READ", noteId, null, AuditOutcome.SUCCESS);
    return revisions.findByNoteIdOrderByRevisionDesc(noteId);
  }

  /** Whether this therapist has written a note for this session, for the wrap-up checklist. */
  @Transactional(readOnly = true)
  public boolean hasNoteForSession(UUID therapistId, UUID sessionId) {
    return !notes.findOwnNotesForSession(therapistId, sessionId).isEmpty();
  }

  private void record(String action, UUID resourceId, UUID patientId, AuditOutcome outcome) {
    audit.record(
        new AuditEntry(
            action,
            "PRIVATE_NOTE",
            resourceId == null ? null : resourceId.toString(),
            patientId,
            outcome));
  }
}
