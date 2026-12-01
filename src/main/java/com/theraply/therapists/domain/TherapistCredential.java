package com.theraply.therapists.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** A qualification the therapist claims; evidence is uploaded to the verification case. */
@Entity
@Table(name = "therapist_credential")
public class TherapistCredential {

  @Id private UUID id;

  @Column(nullable = false)
  private String title;

  @Column private String institution;

  @Column private Integer year;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  protected TherapistCredential() {}

  public TherapistCredential(String title, String institution, Integer year, Instant createdAt) {
    this.id = UUID.randomUUID();
    this.title = title;
    this.institution = institution;
    this.year = year;
    this.createdAt = createdAt;
  }

  /** Value-equality key, used to detect whether an edit really changed the claimed credentials. */
  String signature() {
    return title + '|' + institution + '|' + year;
  }

  public UUID getId() {
    return id;
  }

  public String getTitle() {
    return title;
  }

  public String getInstitution() {
    return institution;
  }

  public Integer getYear() {
    return year;
  }
}
