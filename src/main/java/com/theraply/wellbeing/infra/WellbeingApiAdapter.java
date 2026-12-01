package com.theraply.wellbeing.infra;

import com.theraply.wellbeing.WellbeingApi;
import com.theraply.wellbeing.application.CheckInService;
import com.theraply.wellbeing.application.WorksheetService;
import com.theraply.wellbeing.domain.CheckIn;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Serves the wellbeing module's public API.
 *
 * <p>Note what it returns: timestamps, counts and bare mood numbers. The workspace builds its
 * attention flags from these without ever seeing a note, a journal entry or a worksheet answer.
 */
@Service
class WellbeingApiAdapter implements WellbeingApi {

  private final CheckInService checkIns;
  private final WorksheetService worksheets;
  private final JournalEntryRepository journal;

  WellbeingApiAdapter(
      CheckInService checkIns, WorksheetService worksheets, JournalEntryRepository journal) {
    this.checkIns = checkIns;
    this.worksheets = worksheets;
    this.journal = journal;
  }

  @Override
  @Transactional(readOnly = true)
  public Optional<Instant> lastCheckInAt(UUID patientId) {
    return checkIns.recentMoods(patientId, 1).stream().findFirst().map(CheckIn::getOccurredAt);
  }

  @Override
  @Transactional(readOnly = true)
  public List<Integer> recentMoodScores(UUID patientId, int count) {
    return checkIns.recentMoods(patientId, count).stream().map(CheckIn::getMood).toList();
  }

  @Override
  @Transactional(readOnly = true)
  public int overdueWorksheetCount(UUID patientId) {
    return worksheets.overdueFor(patientId).size();
  }

  @Override
  @Transactional(readOnly = true)
  public Optional<String> journalTextForSafety(UUID entryId, UUID patientId) {
    return journal
        .findById(entryId)
        .filter(entry -> entry.isOwnedBy(patientId))
        .map(
            entry ->
                entry.getTitle() == null
                    ? entry.getBody()
                    : entry.getTitle() + System.lineSeparator() + entry.getBody());
  }

  @Override
  @Transactional(readOnly = true)
  public Optional<JournalSource> journalEntryForAi(UUID entryId, UUID patientId) {
    return journal
        .findById(entryId)
        .filter(entry -> entry.isOwnedBy(patientId))
        .map(
            entry ->
                new JournalSource(
                    entry.getId(),
                    patientId,
                    entry.getTitle(),
                    entry.getBody(),
                    entry.getCreatedAt()));
  }

  @Override
  @Transactional(readOnly = true)
  public java.util.List<UUID> journalEntryIds(UUID patientId) {
    return journal.findByPatientIdOrderByCreatedAtDesc(patientId).stream()
        .map(entry -> entry.getId())
        .toList();
  }
}
