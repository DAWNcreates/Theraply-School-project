package com.theraply.content.domain;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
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
 * One item in the library: an article, a video, a course, a webinar or a guided exercise (section
 * 5.12).
 *
 * <p>No video is hosted here. Media is a URL to somewhere else, which keeps this system out of the
 * business of storing and streaming large files.
 *
 * <p>Nothing here is patient data — it is published material — so none of it is encrypted, and
 * {@code toString()} is safe by default.
 */
@Entity
@Table(name = "content_item")
public class ContentItem {

  public enum Type {
    ARTICLE,
    VIDEO,
    COURSE,
    WEBINAR,
    GUIDED_EXERCISE
  }

  public enum Status {
    DRAFT,
    PUBLISHED,
    ARCHIVED
  }

  @Id private UUID id;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private Type type;

  @Column(nullable = false)
  private String title;

  @Column private String summary;

  @Column private String body;

  @Column private String url;

  @Column(nullable = false, length = 8)
  private String language;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private Status status = Status.DRAFT;

  @Column(name = "author_id")
  private UUID authorId;

  @Column(name = "duration_minutes")
  private Integer durationMinutes;

  /**
   * The billing feature needed to open this item, or null when it is free to everyone. A string
   * rather than an enum reference, so the content module needs no dependency on billing.
   */
  @Column(name = "requires_feature")
  private String requiresFeature;

  @ElementCollection(fetch = FetchType.EAGER)
  @CollectionTable(name = "content_item_topic", joinColumns = @JoinColumn(name = "item_id"))
  @Column(name = "topic")
  private Set<String> topics = new LinkedHashSet<>();

  @Column(name = "published_at")
  private Instant publishedAt;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected ContentItem() {}

  public ContentItem(
      Type type,
      String title,
      String summary,
      String body,
      String url,
      String language,
      Set<String> topics,
      Integer durationMinutes,
      String requiresFeature,
      UUID authorId,
      Instant now) {
    this.id = UUID.randomUUID();
    this.type = type;
    this.title = title;
    this.summary = summary;
    this.body = body;
    this.url = url;
    this.language = language;
    this.topics = topics == null ? new LinkedHashSet<>() : new LinkedHashSet<>(topics);
    this.durationMinutes = durationMinutes;
    this.requiresFeature = requiresFeature;
    this.authorId = authorId;
    this.createdAt = now;
    this.updatedAt = now;
  }

  public void update(
      String title,
      String summary,
      String body,
      String url,
      Set<String> topics,
      Integer durationMinutes,
      String requiresFeature,
      Instant now) {
    this.title = title;
    this.summary = summary;
    this.body = body;
    this.url = url;
    this.topics = topics == null ? new LinkedHashSet<>() : new LinkedHashSet<>(topics);
    this.durationMinutes = durationMinutes;
    this.requiresFeature = requiresFeature;
    this.updatedAt = now;
  }

  public void publish(Instant now) {
    this.status = Status.PUBLISHED;
    this.publishedAt = now;
    this.updatedAt = now;
  }

  public void archive(Instant now) {
    this.status = Status.ARCHIVED;
    this.updatedAt = now;
  }

  public boolean isPublished() {
    return status == Status.PUBLISHED;
  }

  /** True when a paid feature is needed to open it. */
  public boolean isPremium() {
    return requiresFeature != null && !requiresFeature.isBlank();
  }

  public UUID getId() {
    return id;
  }

  public Type getType() {
    return type;
  }

  public String getTitle() {
    return title;
  }

  public String getSummary() {
    return summary;
  }

  public String getBody() {
    return body;
  }

  public String getUrl() {
    return url;
  }

  public String getLanguage() {
    return language;
  }

  public Status getStatus() {
    return status;
  }

  public UUID getAuthorId() {
    return authorId;
  }

  public Integer getDurationMinutes() {
    return durationMinutes;
  }

  public String getRequiresFeature() {
    return requiresFeature;
  }

  public Set<String> getTopics() {
    return Set.copyOf(topics);
  }

  public Instant getPublishedAt() {
    return publishedAt;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
