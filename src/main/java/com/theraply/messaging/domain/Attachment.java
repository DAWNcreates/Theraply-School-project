package com.theraply.messaging.domain;

import com.theraply.shared.privacy.Sensitive;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/**
 * A file shared in a conversation: a document, an image, or a voice message.
 *
 * <p>Only metadata and a storage reference live here; the bytes are held by {@code
 * FileStoragePort}. A file is not served until it has been scanned and found clean — serving first
 * and scanning later would mean the platform distributing malware between a patient and their
 * therapist.
 */
@Entity
@Table(name = "attachment")
@Sensitive // the file name is chosen by a person and can reveal anything
public class Attachment {

  public enum ScanStatus {
    /** Uploaded, not yet scanned. Not downloadable. */
    PENDING,
    /** Scanned and safe. */
    CLEAN,
    /** Malicious. Never downloadable. */
    INFECTED,
    /** The scanner could not decide. Treated as unsafe (N13, fail closed). */
    FAILED;

    public boolean isDownloadable() {
      return this == CLEAN;
    }
  }

  @Id private UUID id;

  @Column(name = "conversation_id", nullable = false, updatable = false)
  private UUID conversationId;

  @Column(name = "uploader_id", nullable = false, updatable = false)
  private UUID uploaderId;

  @Column(name = "storage_key", nullable = false, updatable = false)
  private String storageKey;

  @Column(name = "file_name")
  private String fileName;

  @Column(name = "mime_type", nullable = false, updatable = false)
  private String mimeType;

  @Column(name = "size_bytes", nullable = false, updatable = false)
  private long sizeBytes;

  @Column(name = "duration_seconds")
  private Integer durationSeconds;

  @Enumerated(EnumType.STRING)
  @Column(name = "scan_status", nullable = false)
  private ScanStatus scanStatus = ScanStatus.PENDING;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  protected Attachment() {}

  public Attachment(
      UUID conversationId,
      UUID uploaderId,
      String storageKey,
      String fileName,
      String mimeType,
      long sizeBytes,
      Integer durationSeconds,
      Instant now) {
    this.id = UUID.randomUUID();
    this.conversationId = conversationId;
    this.uploaderId = uploaderId;
    this.storageKey = storageKey;
    this.fileName = fileName;
    this.mimeType = mimeType;
    this.sizeBytes = sizeBytes;
    this.durationSeconds = durationSeconds;
    this.createdAt = now;
  }

  public void recordScanResult(ScanStatus result) {
    this.scanStatus = result;
  }

  public boolean isDownloadable() {
    return scanStatus.isDownloadable();
  }

  /** Identifiers and type only: a file name can say as much as the file (N7). */
  @Override
  public String toString() {
    return "Attachment[id=" + id + ", mimeType=" + mimeType + ", scanStatus=" + scanStatus + "]";
  }

  public UUID getId() {
    return id;
  }

  public UUID getConversationId() {
    return conversationId;
  }

  public UUID getUploaderId() {
    return uploaderId;
  }

  public String getStorageKey() {
    return storageKey;
  }

  public String getFileName() {
    return fileName;
  }

  public String getMimeType() {
    return mimeType;
  }

  public long getSizeBytes() {
    return sizeBytes;
  }

  public Integer getDurationSeconds() {
    return durationSeconds;
  }

  public ScanStatus getScanStatus() {
    return scanStatus;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
