package com.theraply.admin.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** Metadata and a storage reference for an uploaded document; never the file contents. */
@Entity
@Table(name = "verification_document")
public class VerificationDocument {

  public enum ScanStatus {
    PENDING,
    CLEAN,
    INFECTED,
    FAILED
  }

  @Id private UUID id;

  /** For example LICENCE, DIPLOMA, IDENTITY. */
  @Column(nullable = false)
  private String kind;

  @Column(name = "storage_key", nullable = false)
  private String storageKey;

  @Column(name = "mime_type", nullable = false)
  private String mimeType;

  @Column(name = "size_bytes", nullable = false)
  private long sizeBytes;

  @Enumerated(EnumType.STRING)
  @Column(name = "scan_status", nullable = false)
  private ScanStatus scanStatus = ScanStatus.PENDING;

  @Column(name = "uploaded_at", nullable = false)
  private Instant uploadedAt;

  protected VerificationDocument() {}

  public VerificationDocument(
      String kind, String storageKey, String mimeType, long sizeBytes, Instant uploadedAt) {
    this.id = UUID.randomUUID();
    this.kind = kind;
    this.storageKey = storageKey;
    this.mimeType = mimeType;
    this.sizeBytes = sizeBytes;
    this.uploadedAt = uploadedAt;
  }

  public void recordScanResult(ScanStatus result) {
    this.scanStatus = result;
  }

  public UUID getId() {
    return id;
  }

  public String getKind() {
    return kind;
  }

  public String getStorageKey() {
    return storageKey;
  }

  public String getMimeType() {
    return mimeType;
  }

  public long getSizeBytes() {
    return sizeBytes;
  }

  public ScanStatus getScanStatus() {
    return scanStatus;
  }

  public Instant getUploadedAt() {
    return uploadedAt;
  }
}
