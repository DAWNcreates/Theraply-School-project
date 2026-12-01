package com.theraply.clinical.api;

import com.theraply.clinical.application.PrivateNoteService;
import com.theraply.clinical.domain.PrivateNote;
import com.theraply.clinical.domain.PrivateNoteRevision;
import com.theraply.shared.security.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Private therapist notes (section 5.9, N2).
 *
 * <p>Therapists only, and always their own notes — the author comes from the token and is part of
 * every lookup, so there is no id a patient or another therapist could substitute. A note that is
 * not yours is 404, never 403: confirming that a note exists would already say something about the
 * patient.
 *
 * <p>This controller is a separate resource tree from everything patient-facing on purpose. The
 * brief requires the distinction between patient-visible and private therapist information to be
 * unmistakable in the API shape, so there is no shared endpoint with a visibility flag and no way
 * to reach a note from a patient-facing path.
 */
@RestController
@RequestMapping("/api/v1/clinical")
@PreAuthorize("hasRole('THERAPIST')")
@Tag(name = "Private notes")
class PrivateNoteController {

  @Schema(description = "A private note. Never returned to anyone but its author.")
  record NoteResponse(
      UUID noteId,
      UUID patientId,
      UUID sessionId,
      String content,
      int revision,
      Instant createdAt,
      Instant updatedAt) {

    static NoteResponse of(PrivateNote note) {
      return new NoteResponse(
          note.getId(),
          note.getPatientId(),
          note.getSessionId(),
          note.getContent(),
          note.getRevision(),
          note.getCreatedAt(),
          note.getUpdatedAt());
    }

    /** Identifiers only, even in a DTO: this body is the most restricted text in the product. */
    @Override
    public String toString() {
      return "NoteResponse[noteId=" + noteId + ", revision=" + revision + "]";
    }
  }

  record RevisionResponse(int revision, String content, Instant createdAt) {

    static RevisionResponse of(PrivateNoteRevision revision) {
      return new RevisionResponse(
          revision.getRevision(), revision.getContent(), revision.getCreatedAt());
    }

    @Override
    public String toString() {
      return "RevisionResponse[revision=" + revision + "]";
    }
  }

  record WriteNoteRequest(@NotBlank @Size(max = 20000) String content, UUID sessionId) {

    @Override
    public String toString() {
      return "WriteNoteRequest[sessionId=" + sessionId + "]";
    }
  }

  record ReviseNoteRequest(@NotBlank @Size(max = 20000) String content) {

    @Override
    public String toString() {
      return "ReviseNoteRequest[]";
    }
  }

  private final PrivateNoteService notes;

  PrivateNoteController(PrivateNoteService notes) {
    this.notes = notes;
  }

  @PostMapping("/patients/{patientId}/notes")
  @ResponseStatus(HttpStatus.CREATED)
  @Operation(summary = "Write a private note about a patient")
  NoteResponse write(@PathVariable UUID patientId, @Valid @RequestBody WriteNoteRequest request) {
    return NoteResponse.of(
        notes.write(CurrentUser.require().id(), patientId, request.sessionId(), request.content()));
  }

  @GetMapping("/patients/{patientId}/notes")
  @Operation(
      summary = "My notes about a patient",
      description = "Only notes this therapist wrote. Every read is audited.")
  List<NoteResponse> list(@PathVariable UUID patientId) {
    return notes.listOwnNotes(CurrentUser.require().id(), patientId).stream()
        .map(NoteResponse::of)
        .toList();
  }

  @GetMapping("/notes/{noteId}")
  @Operation(summary = "One of my notes")
  NoteResponse read(@PathVariable UUID noteId) {
    return NoteResponse.of(notes.read(noteId, CurrentUser.require().id()));
  }

  @PutMapping("/notes/{noteId}")
  @Operation(
      summary = "Revise a note",
      description = "The previous text is kept as a revision; nothing is overwritten.")
  NoteResponse revise(@PathVariable UUID noteId, @Valid @RequestBody ReviseNoteRequest request) {
    return NoteResponse.of(notes.revise(noteId, CurrentUser.require().id(), request.content()));
  }

  @GetMapping("/notes/{noteId}/revisions")
  @Operation(summary = "The history of a note")
  List<RevisionResponse> history(@PathVariable UUID noteId) {
    return notes.history(noteId, CurrentUser.require().id()).stream()
        .map(RevisionResponse::of)
        .toList();
  }
}
