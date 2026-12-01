package com.theraply.identity.domain;

import com.theraply.identity.ConsentType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/**
 * One grant of one consent version. Withdrawal sets {@code withdrawnAt}; rows are never deleted, so
 * the consent history stays auditable (N4, N6).
 */
@Entity
@Table(name = "consent")
public class Consent {

  @Id private UUID id;

  @Column(name = "user_id", nullable = false)
  private UUID userId;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private ConsentType type;

  /** Version of the document the user agreed to, for example "2026-01-terms". */
  @Column(nullable = false)
  private String version;

  @Column(name = "granted_at", nullable = false)
  private Instant grantedAt;

  @Column(name = "withdrawn_at")
  private Instant withdrawnAt;

  protected Consent() {}

  public Consent(UUID userId, ConsentType type, String version, Instant grantedAt) {
    this.id = UUID.randomUUID();
    this.userId = userId;
    this.type = type;
    this.version = version;
    this.grantedAt = grantedAt;
  }

  public boolean isActive() {
    return withdrawnAt == null;
  }

  public void withdraw(Instant now) {
    if (withdrawnAt == null) {
      withdrawnAt = now;
    }
  }

  public UUID getId() {
    return id;
  }

  public UUID getUserId() {
    return userId;
  }

  public ConsentType getType() {
    return type;
  }

  public String getVersion() {
    return version;
  }

  public Instant getGrantedAt() {
    return grantedAt;
  }

  public Instant getWithdrawnAt() {
    return withdrawnAt;
  }
}
