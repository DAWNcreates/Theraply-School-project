package com.theraply.wellbeing.api;

import com.theraply.shared.security.CurrentUser;
import com.theraply.wellbeing.api.WellbeingDtos.JournalEntryRequest;
import com.theraply.wellbeing.api.WellbeingDtos.JournalEntryResponse;
import com.theraply.wellbeing.api.WellbeingDtos.ShareRequest;
import com.theraply.wellbeing.api.WellbeingDtos.ShareResponse;
import com.theraply.wellbeing.application.JournalService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * The patient's journal (section 5.10, N3).
 *
 * <p>Writing is the patient's alone. Reading is the patient's, plus any therapist they shared a
 * particular entry with — and only while the care relationship lasts. Journal sharing is per entry
 * and is deliberately not covered by a care scope: a patient granting the MOOD scope has not
 * thereby opened their diary.
 */
@RestController
@RequestMapping("/api/v1/journal")
@PreAuthorize("hasAnyRole('PATIENT','THERAPIST')")
@Tag(name = "Journal")
class JournalController {

  private final JournalService journal;

  JournalController(JournalService journal) {
    this.journal = journal;
  }

  @GetMapping("/entries")
  @PreAuthorize("hasRole('PATIENT')")
  @Operation(summary = "My journal")
  List<JournalEntryResponse> mine() {
    return journal.own(CurrentUser.require().id()).stream().map(JournalEntryResponse::of).toList();
  }

  @PostMapping("/entries")
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("hasRole('PATIENT')")
  @Operation(summary = "Write an entry", description = "Private until explicitly shared.")
  JournalEntryResponse write(@Valid @RequestBody JournalEntryRequest request) {
    return JournalEntryResponse.of(
        journal.write(
            CurrentUser.require().id(),
            request.title(),
            request.body(),
            request.mood(),
            request.tags()));
  }

  @GetMapping("/entries/{entryId}")
  @Operation(
      summary = "One entry",
      description = "The owner, or a therapist this entry was shared with.")
  JournalEntryResponse read(@PathVariable UUID entryId) {
    return JournalEntryResponse.of(journal.read(entryId, CurrentUser.require().id()));
  }

  @PutMapping("/entries/{entryId}")
  @PreAuthorize("hasRole('PATIENT')")
  @Operation(summary = "Edit an entry")
  JournalEntryResponse update(
      @PathVariable UUID entryId, @Valid @RequestBody JournalEntryRequest request) {
    return JournalEntryResponse.of(
        journal.update(
            entryId,
            CurrentUser.require().id(),
            request.title(),
            request.body(),
            request.mood(),
            request.tags()));
  }

  @DeleteMapping("/entries/{entryId}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @PreAuthorize("hasRole('PATIENT')")
  @Operation(summary = "Delete an entry and every share of it")
  void delete(@PathVariable UUID entryId) {
    journal.delete(entryId, CurrentUser.require().id());
  }

  @PostMapping("/entries/{entryId}/share")
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("hasRole('PATIENT')")
  @Operation(
      summary = "Share this entry with my therapist",
      description = "Requires the journal-sharing consent and an active care relationship.")
  void share(@PathVariable UUID entryId, @Valid @RequestBody ShareRequest request) {
    journal.share(entryId, CurrentUser.require().id(), request.therapistId());
  }

  @GetMapping("/shares")
  @PreAuthorize("hasRole('PATIENT')")
  @Operation(
      summary = "Which of my entries are shared",
      description = "Every current share of the caller's own entries, newest first.")
  List<ShareResponse> myShares() {
    return journal.sharesByPatient(CurrentUser.require().id()).stream()
        .map(s -> new ShareResponse(s.getEntryId(), s.getTherapistId(), s.getSharedAt()))
        .toList();
  }

  @DeleteMapping("/entries/{entryId}/share/{therapistId}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @PreAuthorize("hasRole('PATIENT')")
  @Operation(summary = "Stop sharing this entry", description = "Takes effect immediately.")
  void revoke(@PathVariable UUID entryId, @PathVariable UUID therapistId) {
    journal.revoke(entryId, CurrentUser.require().id(), therapistId);
  }

  @GetMapping("/patients/{patientId}/shared")
  @PreAuthorize("hasRole('THERAPIST')")
  @Operation(
      summary = "Entries this patient shared with me",
      description = "Only entries shared explicitly; never the whole journal.")
  List<JournalEntryResponse> sharedWithMe(@PathVariable UUID patientId) {
    return journal.sharedWith(patientId, CurrentUser.require().id()).stream()
        .map(JournalEntryResponse::of)
        .toList();
  }
}
