package com.theraply.wellbeing;

import java.time.Instant;
import java.util.UUID;

/**
 * Published when a patient writes or edits a journal entry, so the safety pipeline can assess it
 * after it is saved (section 6.4). Identifiers only; the entry itself stays private (N3).
 */
public record JournalEntryWritten(UUID entryId, UUID patientId, Instant writtenAt) {}
