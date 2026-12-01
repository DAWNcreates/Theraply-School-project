package com.theraply.clinical;

import java.time.Instant;
import java.util.UUID;

/**
 * Published when a therapist writes a private note, so the session wrap-up checklist can tick that
 * step (section 5.8).
 *
 * <p>Carries identifiers only, and there is no accompanying API for a listener to fetch the content
 * with. That is the point: the wrap-up needs to know a note exists, and nothing outside the
 * clinical module may know what it says (N2).
 */
public record PrivateNoteWritten(
    UUID noteId, UUID therapistId, UUID patientId, UUID sessionId, Instant writtenAt) {}
