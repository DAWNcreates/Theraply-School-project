package com.theraply.wellbeing;

import java.time.Instant;
import java.util.UUID;

/**
 * Published when a patient deletes a journal entry.
 *
 * <p>Derived data follows the source (N3): whoever built something from an entry — vectors,
 * insights — removes it when this arrives. Identifiers only.
 */
public record JournalEntryDeleted(UUID entryId, UUID patientId, Instant deletedAt) {}
