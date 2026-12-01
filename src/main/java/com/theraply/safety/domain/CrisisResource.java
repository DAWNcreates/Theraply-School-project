package com.theraply.safety.domain;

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
 * A crisis contact, as data (section 6.4).
 *
 * <p>A resource is only trustworthy once a named person has checked it. Placeholders exist so the
 * pipeline has something to show in demo, and they can never be marked verified — a database
 * constraint enforces it — because verifying a placeholder would put a fictitious number in front
 * of someone in crisis. Production serves verified rows only.
 */
@Entity
@Table(name = "crisis_resource")
public class CrisisResource {

  public enum Type {
    HOTLINE,
    TEXT_LINE,
    EMERGENCY,
    WEBSITE
  }

  @Id private UUID id;

  @Column(nullable = false, length = 2)
  private String country;

  @Column(nullable = false, length = 8)
  private String language;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private Type type;

  @Column(nullable = false)
  private String name;

  @Column(nullable = false)
  private String contact;

  @Column private String hours;

  @Column(nullable = false, updatable = false)
  private boolean placeholder;

  @Column(name = "verified_by")
  private String verifiedBy;

  @Column(name = "verified_at")
  private Instant verifiedAt;

  @Column(nullable = false)
  private boolean active = true;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected CrisisResource() {}

  /** A real resource, entered by an administrator. It is unverified until someone verifies it. */
  public CrisisResource(
      String country,
      String language,
      Type type,
      String name,
      String contact,
      String hours,
      Instant now) {
    this.id = UUID.randomUUID();
    this.country = country;
    this.language = language;
    this.type = type;
    this.name = name;
    this.contact = contact;
    this.hours = hours;
    this.placeholder = false;
    this.createdAt = now;
    this.updatedAt = now;
  }

  /**
   * Records who checked this resource and when. Any edit afterwards clears it, because a changed
   * number is an unchecked number.
   *
   * @throws IllegalStateException for a placeholder, which must be replaced rather than verified
   */
  public void verify(String verifiedBy, Instant now) {
    if (placeholder) {
      throw new IllegalStateException("A placeholder cannot be verified; create a real resource");
    }
    this.verifiedBy = verifiedBy;
    this.verifiedAt = now;
    this.updatedAt = now;
  }

  public void update(String name, String contact, String hours, Type type, Instant now) {
    this.name = name;
    this.contact = contact;
    this.hours = hours;
    this.type = type;
    this.verifiedBy = null;
    this.verifiedAt = null;
    this.updatedAt = now;
  }

  public void deactivate(Instant now) {
    this.active = false;
    this.updatedAt = now;
  }

  public boolean isVerified() {
    return !placeholder && verifiedAt != null;
  }

  public UUID getId() {
    return id;
  }

  public String getCountry() {
    return country;
  }

  public String getLanguage() {
    return language;
  }

  public Type getType() {
    return type;
  }

  public String getName() {
    return name;
  }

  public String getContact() {
    return contact;
  }

  public String getHours() {
    return hours;
  }

  public boolean isPlaceholder() {
    return placeholder;
  }

  public String getVerifiedBy() {
    return verifiedBy;
  }

  public Instant getVerifiedAt() {
    return verifiedAt;
  }

  public boolean isActive() {
    return active;
  }
}
