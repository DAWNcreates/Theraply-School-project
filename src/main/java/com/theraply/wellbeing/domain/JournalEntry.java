package com.theraply.wellbeing.domain;

import com.theraply.shared.crypto.EncryptedStringConverter;
import com.theraply.shared.privacy.Sensitive;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;

/**
 * A patient's journal entry (section 5.10, N3).
 *
 * <p>Private by default and shared one entry at a time. There is deliberately no "shared" flag on
 * this entity: visibility lives entirely in {@code JournalShare} rows, so a new entry is private
 * because nothing grants access to it yet, not because a boolean happened to default to false.
 *
 * <p>The body is encrypted (N5) and never printed (N7).
 */
@Entity
@Table(name = "journal_entry")
@Sensitive // a patient's own writing about their mental health
public class JournalEntry {

  @Id private UUID id;

  @Column(name = "patient_id", nullable = false, updatable = false)
  private UUID patientId;

  @Column private String title;

  @Convert(converter = EncryptedStringConverter.class)
  @Column(nullable = false)
  private String body;

  @Column private Integer mood;

  @ElementCollection(fetch = FetchType.EAGER)
  @CollectionTable(name = "journal_entry_tag", joinColumns = @JoinColumn(name = "entry_id"))
  @Column(name = "tag")
  private Set<String> tags = new LinkedHashSet<>();

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected JournalEntry() {}

  public JournalEntry(
      UUID patientId, String title, String body, Integer mood, Set<String> tags, Instant now) {
    this.id = UUID.randomUUID();
    this.patientId = patientId;
    this.title = title;
    this.body = body;
    this.mood = mood;
    this.tags = tags == null ? new LinkedHashSet<>() : new LinkedHashSet<>(tags);
    this.createdAt = now;
    this.updatedAt = now;
  }

  public void update(String title, String body, Integer mood, Set<String> tags, Instant now) {
    this.title = title;
    this.body = body;
    this.mood = mood;
    this.tags = tags == null ? new LinkedHashSet<>() : new LinkedHashSet<>(tags);
    this.updatedAt = now;
  }

  public boolean isOwnedBy(UUID patientId) {
    return this.patientId.equals(patientId);
  }

  /** Title and body are the patient's own words (N7). */
  @Override
  public String toString() {
    return "JournalEntry[id=" + id + ", patientId=" + patientId + "]";
  }

  public UUID getId() {
    return id;
  }

  public UUID getPatientId() {
    return patientId;
  }

  public String getTitle() {
    return title;
  }

  public String getBody() {
    return body;
  }

  public Integer getMood() {
    return mood;
  }

  public Set<String> getTags() {
    return Set.copyOf(tags);
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public Instant getUpdatedAt() {
    return updatedAt;
  }
}
