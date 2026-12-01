package com.theraply.wellbeing.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.io.Serializable;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/**
 * One patient sharing one journal entry with one therapist (N3).
 *
 * <p>Revoking deletes the row rather than flipping a flag: there is no "revoked" state that a
 * future query could mistake for a grant, and the absence of a row is unambiguous.
 */
@Entity
@Table(name = "journal_share")
public class JournalShare {

  @Embeddable
  public record Id(
      @Column(name = "entry_id") UUID entryId, @Column(name = "therapist_id") UUID therapistId)
      implements Serializable {

    public Id {
      Objects.requireNonNull(entryId, "entryId");
      Objects.requireNonNull(therapistId, "therapistId");
    }
  }

  @EmbeddedId private Id id;

  @Column(name = "shared_at", nullable = false)
  private Instant sharedAt;

  protected JournalShare() {}

  public JournalShare(UUID entryId, UUID therapistId, Instant now) {
    this.id = new Id(entryId, therapistId);
    this.sharedAt = now;
  }

  public Id getId() {
    return id;
  }

  public UUID getEntryId() {
    return id.entryId();
  }

  public UUID getTherapistId() {
    return id.therapistId();
  }

  public Instant getSharedAt() {
    return sharedAt;
  }
}
