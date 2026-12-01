package com.theraply.wellbeing.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.UUID;

/**
 * A worksheet in the library (section 5.10).
 *
 * <p>Versioned and per-language, because a template that changes shape must not retroactively
 * invalidate submissions already made against it: an assignment points at one version, and editing
 * publishes a new one.
 *
 * <p>Field definitions are stored as JSON rather than as columns, so adding a worksheet type — or a
 * therapist writing their own — needs no migration.
 */
@Entity
@Table(name = "worksheet_template")
public class WorksheetTemplate {

  public enum Status {
    DRAFT,
    PUBLISHED,
    ARCHIVED
  }

  @Id private UUID id;

  /** Stable across versions and languages: the thought record is always {@code THOUGHT_RECORD}. */
  @Column(nullable = false, updatable = false)
  private String code;

  @Column(nullable = false, updatable = false)
  private int version;

  @Column(nullable = false, updatable = false, length = 8)
  private String language;

  @Column(nullable = false)
  private String title;

  @Column private String description;

  @Column(nullable = false, columnDefinition = "jsonb")
  @org.hibernate.annotations.JdbcTypeCode(org.hibernate.type.SqlTypes.JSON)
  private String fields;

  /** Null for library templates; set when a therapist wrote their own. */
  @Column(name = "author_id", updatable = false)
  private UUID authorId;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private Status status = Status.DRAFT;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version
  @Column(name = "version_lock")
  private long versionLock;

  protected WorksheetTemplate() {}

  public WorksheetTemplate(
      String code,
      int version,
      String language,
      String title,
      String description,
      String fieldsJson,
      UUID authorId,
      Status status,
      Instant now) {
    this.id = UUID.randomUUID();
    this.code = code;
    this.version = version;
    this.language = language;
    this.title = title;
    this.description = description;
    this.fields = fieldsJson;
    this.authorId = authorId;
    this.status = status;
    this.createdAt = now;
    this.updatedAt = now;
  }

  public void publish(Instant now) {
    this.status = Status.PUBLISHED;
    this.updatedAt = now;
  }

  public void archive(Instant now) {
    this.status = Status.ARCHIVED;
    this.updatedAt = now;
  }

  public boolean isAssignable() {
    return status == Status.PUBLISHED;
  }

  /** A therapist may assign a library template, or one they wrote themselves. */
  public boolean isUsableBy(UUID therapistId) {
    return authorId == null || authorId.equals(therapistId);
  }

  public UUID getId() {
    return id;
  }

  public String getCode() {
    return code;
  }

  public int getVersion() {
    return version;
  }

  public String getLanguage() {
    return language;
  }

  public String getTitle() {
    return title;
  }

  public String getDescription() {
    return description;
  }

  public String getFields() {
    return fields;
  }

  public UUID getAuthorId() {
    return authorId;
  }

  public Status getStatus() {
    return status;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
