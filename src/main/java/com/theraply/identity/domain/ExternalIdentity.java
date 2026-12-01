package com.theraply.identity.domain;

import com.theraply.shared.privacy.Sensitive;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** A social sign-in identity: the provider's stable subject linked to one account. */
@Entity
@Table(name = "external_identity")
@Sensitive
public class ExternalIdentity {

  public enum Provider {
    GOOGLE,
    APPLE
  }

  @Id private UUID id;

  @Column(name = "user_id", nullable = false)
  private UUID userId;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private Provider provider;

  @Column(nullable = false)
  private String subject;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  protected ExternalIdentity() {}

  public ExternalIdentity(UUID userId, Provider provider, String subject, Instant createdAt) {
    this.id = UUID.randomUUID();
    this.userId = userId;
    this.provider = provider;
    this.subject = subject;
    this.createdAt = createdAt;
  }

  public UUID getUserId() {
    return userId;
  }

  public Provider getProvider() {
    return provider;
  }

  public String getSubject() {
    return subject;
  }

  /** The subject identifies a real person at the provider: never print it. */
  @Override
  public String toString() {
    return "ExternalIdentity[id=" + id + ", provider=" + provider + "]";
  }
}
