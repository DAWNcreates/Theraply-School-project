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

/** A one-time code, stored hashed, with an expiry and an attempt limit (N8). */
@Entity
@Table(name = "otp_challenge")
@Sensitive
public class OtpChallenge {

  public enum Purpose {
    PHONE_VERIFICATION
  }

  /** Wrong codes tolerated before the challenge is burned. */
  public static final int MAX_ATTEMPTS = 5;

  @Id private UUID id;

  @Column(name = "user_id", nullable = false)
  private UUID userId;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private Purpose purpose;

  /** The phone number the code was sent to. */
  @Column(nullable = false)
  private String destination;

  @Column(name = "code_hash", nullable = false)
  private String codeHash;

  @Column(nullable = false)
  private int attempts;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "expires_at", nullable = false)
  private Instant expiresAt;

  @Column(name = "consumed_at")
  private Instant consumedAt;

  protected OtpChallenge() {}

  public OtpChallenge(
      UUID userId,
      Purpose purpose,
      String destination,
      String codeHash,
      Instant createdAt,
      Instant expiresAt) {
    this.id = UUID.randomUUID();
    this.userId = userId;
    this.purpose = purpose;
    this.destination = destination;
    this.codeHash = codeHash;
    this.createdAt = createdAt;
    this.expiresAt = expiresAt;
  }

  public boolean isUsable(Instant now) {
    return consumedAt == null && attempts < MAX_ATTEMPTS && expiresAt.isAfter(now);
  }

  public void recordFailedAttempt() {
    attempts++;
  }

  public void consume(Instant now) {
    this.consumedAt = now;
  }

  public String getCodeHash() {
    return codeHash;
  }

  public UUID getId() {
    return id;
  }

  public UUID getUserId() {
    return userId;
  }

  public String getDestination() {
    return destination;
  }

  public int getAttempts() {
    return attempts;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public Instant getExpiresAt() {
    return expiresAt;
  }

  public Instant getConsumedAt() {
    return consumedAt;
  }

  /** Never print the code hash or the destination. */
  @Override
  public String toString() {
    return "OtpChallenge[id=" + id + ", purpose=" + purpose + ", attempts=" + attempts + "]";
  }
}
