package com.theraply.wellbeing.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.identity.ConsentType;
import com.theraply.identity.ConsentWithdrawn;
import com.theraply.identity.IdentityApi;
import com.theraply.shared.error.BusinessRuleException;
import com.theraply.shared.error.NotFoundException;
import com.theraply.wellbeing.JournalEntryDeleted;
import com.theraply.wellbeing.JournalEntryWritten;
import com.theraply.wellbeing.domain.JournalEntry;
import com.theraply.wellbeing.domain.JournalShare;
import com.theraply.wellbeing.infra.JournalEntryRepository;
import com.theraply.wellbeing.infra.JournalShareRepository;
import java.time.Clock;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.modulith.events.ApplicationModuleListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The patient's journal (section 5.10, N3).
 *
 * <p>Private by default, shared one entry at a time, revocable at any moment. Sharing is gated on
 * the JOURNAL_SHARING consent, and withdrawing that consent revokes every share the patient has
 * ever made — the brief's rule that derived data follows the source, applied to visibility (N4).
 */
@Service
public class JournalService {

  private final JournalEntryRepository entries;
  private final JournalShareRepository shares;
  private final SharingPolicy sharing;
  private final IdentityApi identity;
  private final AuditService audit;
  private final ApplicationEventPublisher events;
  private final Clock clock;

  JournalService(
      JournalEntryRepository entries,
      JournalShareRepository shares,
      SharingPolicy sharing,
      IdentityApi identity,
      AuditService audit,
      ApplicationEventPublisher events,
      Clock clock) {
    this.entries = entries;
    this.shares = shares;
    this.sharing = sharing;
    this.identity = identity;
    this.audit = audit;
    this.events = events;
    this.clock = clock;
  }

  @Transactional
  public JournalEntry write(
      UUID patientId, String title, String body, Integer mood, Set<String> tags) {
    JournalEntry saved =
        entries.save(new JournalEntry(patientId, title, body, mood, tags, clock.instant()));
    // Assessed after it is saved, never before: writing in a journal is never blocked (N13).
    events.publishEvent(new JournalEntryWritten(saved.getId(), patientId, clock.instant()));
    return saved;
  }

  @Transactional
  public JournalEntry update(
      UUID entryId, UUID patientId, String title, String body, Integer mood, Set<String> tags) {
    JournalEntry entry = requireOwn(entryId, patientId);
    entry.update(title, body, mood, tags, clock.instant());
    JournalEntry saved = entries.save(entry);
    events.publishEvent(new JournalEntryWritten(saved.getId(), patientId, clock.instant()));
    return saved;
  }

  @Transactional
  public void delete(UUID entryId, UUID patientId) {
    JournalEntry entry = requireOwn(entryId, patientId);
    // Shares go with it; there is nothing left to be shared.
    shares.deleteByIdEntryId(entryId);
    entries.delete(entry);
    // Anything derived from the entry goes too (N3): vectors, insights, whatever comes later.
    events.publishEvent(new JournalEntryDeleted(entryId, patientId, clock.instant()));
  }

  /** The patient's own entries, all of them. */
  @Transactional(readOnly = true)
  public List<JournalEntry> own(UUID patientId) {
    return entries.findByPatientIdOrderByCreatedAtDesc(patientId);
  }

  /**
   * What a therapist may see: only entries shared with them personally.
   *
   * <p>Deliberately not gated on a care scope — journal sharing is per entry and is not covered by
   * any scope (section 5.4). An active relationship is still required, so a therapist the patient
   * has left cannot read entries they were once shown.
   */
  @Transactional
  public List<JournalEntry> sharedWith(UUID patientId, UUID therapistId) {
    if (!sharing.hasActiveRelationship(therapistId, patientId)) {
      throw new NotFoundException();
    }
    List<JournalEntry> shared = entries.findSharedWith(patientId, therapistId);
    audit.record(
        new AuditEntry(
            "JOURNAL_SHARED_ENTRIES_READ",
            "JOURNAL_ENTRY",
            String.valueOf(shared.size()),
            patientId,
            AuditOutcome.SUCCESS));
    return shared;
  }

  /** One entry, for its owner or a therapist it was shared with. */
  @Transactional
  public JournalEntry read(UUID entryId, UUID callerId) {
    JournalEntry entry = entries.findById(entryId).orElseThrow(NotFoundException::new);

    if (entry.isOwnedBy(callerId)) {
      return entry;
    }
    boolean shared =
        shares.findById(new JournalShare.Id(entryId, callerId)).isPresent()
            && sharing.hasActiveRelationship(callerId, entry.getPatientId());

    audit.record(
        new AuditEntry(
            "JOURNAL_ENTRY_READ",
            "JOURNAL_ENTRY",
            entryId.toString(),
            entry.getPatientId(),
            shared ? AuditOutcome.SUCCESS : AuditOutcome.DENIED));

    if (!shared) {
      throw new NotFoundException();
    }
    return entry;
  }

  /**
   * Shares one entry with one therapist.
   *
   * @throws com.theraply.shared.error.ApiException 422 without the JOURNAL_SHARING consent
   */
  @Transactional
  public JournalShare share(UUID entryId, UUID patientId, UUID therapistId) {
    JournalEntry entry = requireOwn(entryId, patientId);

    if (!identity.hasActiveConsent(patientId, ConsentType.JOURNAL_SHARING)) {
      throw new BusinessRuleException(
          "consent-required", java.util.Map.of("consentType", ConsentType.JOURNAL_SHARING.name()));
    }
    if (!sharing.hasActiveRelationship(therapistId, patientId)) {
      throw new BusinessRuleException("no-care-relationship");
    }

    JournalShare share = shares.save(new JournalShare(entry.getId(), therapistId, clock.instant()));
    audit.record(
        new AuditEntry(
            "JOURNAL_ENTRY_SHARED",
            "JOURNAL_ENTRY",
            entryId.toString(),
            patientId,
            AuditOutcome.SUCCESS));
    return share;
  }

  /** Revokes a share. Deleting the row rather than flagging it leaves nothing to misread. */
  @Transactional
  public void revoke(UUID entryId, UUID patientId, UUID therapistId) {
    requireOwn(entryId, patientId);
    shares.deleteById(new JournalShare.Id(entryId, therapistId));
    audit.record(
        new AuditEntry(
            "JOURNAL_ENTRY_SHARE_REVOKED",
            "JOURNAL_ENTRY",
            entryId.toString(),
            patientId,
            AuditOutcome.SUCCESS));
  }

  /** Which of my entries are shared, and with whom — so the journal can show it. */
  @Transactional(readOnly = true)
  public List<JournalShare> sharesByPatient(UUID patientId) {
    return shares.findByPatient(patientId);
  }

  @Transactional(readOnly = true)
  public List<JournalShare> sharesOf(UUID entryId, UUID patientId) {
    requireOwn(entryId, patientId);
    return shares.findByIdEntryId(entryId);
  }

  /**
   * N4: withdrawing the journal-sharing consent revokes every share the patient made. The entries
   * themselves are untouched — they are the patient's, and withdrawing a consent is not deleting a
   * diary.
   */
  @ApplicationModuleListener
  void onConsentWithdrawn(ConsentWithdrawn event) {
    if (event.type() != ConsentType.JOURNAL_SHARING) {
      return;
    }
    int revoked = 0;
    for (JournalEntry entry : entries.findByPatientIdOrderByCreatedAtDesc(event.userId())) {
      List<JournalShare> entryShares = shares.findByIdEntryId(entry.getId());
      revoked += entryShares.size();
      shares.deleteAll(entryShares);
    }
    if (revoked > 0) {
      audit.record(
          new AuditEntry(
              "JOURNAL_SHARES_REVOKED_BY_CONSENT_WITHDRAWAL",
              "JOURNAL_ENTRY",
              String.valueOf(revoked),
              event.userId(),
              AuditOutcome.SUCCESS));
    }
  }

  private JournalEntry requireOwn(UUID entryId, UUID patientId) {
    return entries
        .findById(entryId)
        .filter(entry -> entry.isOwnedBy(patientId))
        .orElseThrow(NotFoundException::new);
  }
}
