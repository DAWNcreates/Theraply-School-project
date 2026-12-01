package com.theraply.messaging.application;

import com.theraply.audit.AuditEntry;
import com.theraply.audit.AuditOutcome;
import com.theraply.audit.AuditService;
import com.theraply.messaging.domain.Attachment;
import com.theraply.messaging.domain.Conversation;
import com.theraply.messaging.domain.FileStoragePort;
import com.theraply.messaging.domain.ScanPort;
import com.theraply.messaging.infra.AttachmentRepository;
import com.theraply.shared.error.NotFoundException;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.time.Clock;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Uploading and serving attachments, including voice messages (section 5.7).
 *
 * <p>Order matters here and is deliberate: the bytes are read once, scanned, and only then stored
 * and recorded. Storing first and scanning later leaves a window in which a malicious file has a
 * download URL, and a file that has not been proven clean is never served (N13).
 */
@Service
public class AttachmentService {

  /** An attachment ready to be streamed back. */
  public record DownloadableAttachment(Attachment attachment, InputStream content) {}

  private final AttachmentRepository attachments;
  private final ConversationService conversations;
  private final FileStoragePort storage;
  private final ScanPort scanner;
  private final AuditService audit;
  private final MessagingProperties properties;
  private final Clock clock;

  AttachmentService(
      AttachmentRepository attachments,
      ConversationService conversations,
      FileStoragePort storage,
      ScanPort scanner,
      AuditService audit,
      MessagingProperties properties,
      Clock clock) {
    this.attachments = attachments;
    this.conversations = conversations;
    this.storage = storage;
    this.scanner = scanner;
    this.audit = audit;
    this.properties = properties;
    this.clock = clock;
  }

  /**
   * Accepts an upload into a conversation the caller participates in.
   *
   * @throws com.theraply.shared.error.ApiException 422 when the file is too large or the type is
   *     not on the allowlist
   */
  @Transactional
  public Attachment upload(
      UUID conversationId,
      UUID uploaderId,
      InputStream content,
      String fileName,
      String mimeType,
      long declaredSize,
      Integer durationSeconds) {

    Conversation conversation = conversations.requireParticipant(conversationId, uploaderId);
    if (!conversation.getStatus().acceptsMessages()) {
      throw MessagingErrors.conversationClosed();
    }
    if (!properties.allows(mimeType)) {
      throw MessagingErrors.attachmentTypeNotAllowed(mimeType);
    }
    if (declaredSize > properties.maxAttachmentBytes()) {
      throw MessagingErrors.attachmentTooLarge(properties.maxAttachmentBytes());
    }

    // Read once, with a hard ceiling: the declared size is the client's claim, not a fact. One
    // extra byte is read so a stream that lies about its length is caught rather than truncated.
    byte[] bytes = readAtMost(content, properties.maxAttachmentBytes());

    Attachment.ScanStatus verdict = scanner.scan(new ByteArrayInputStream(bytes));
    FileStoragePort.StoredFile stored = storage.store(new ByteArrayInputStream(bytes), mimeType);

    Attachment attachment =
        new Attachment(
            conversationId,
            uploaderId,
            stored.storageKey(),
            fileName,
            mimeType,
            stored.sizeBytes(),
            durationSeconds,
            clock.instant());
    attachment.recordScanResult(verdict);

    audit.record(
        new AuditEntry(
            "ATTACHMENT_UPLOADED",
            "ATTACHMENT",
            attachment.getId().toString(),
            conversation.getPatientId(),
            verdict.isDownloadable() ? AuditOutcome.SUCCESS : AuditOutcome.DENIED));

    return attachments.save(attachment);
  }

  /**
   * Streams an attachment back to a participant of its conversation.
   *
   * @throws com.theraply.shared.error.ApiException 404 when the caller is not a participant, 422
   *     when the file has not been proven clean
   */
  @Transactional(readOnly = true)
  public DownloadableAttachment download(UUID attachmentId, UUID userId) {
    Attachment attachment = attachments.findById(attachmentId).orElseThrow(NotFoundException::new);
    Conversation conversation =
        conversations.requireParticipant(attachment.getConversationId(), userId);

    if (!attachment.isDownloadable()) {
      throw MessagingErrors.attachmentNotAvailable(attachment.getScanStatus().name());
    }

    audit.record(
        new AuditEntry(
            "ATTACHMENT_DOWNLOADED",
            "ATTACHMENT",
            attachment.getId().toString(),
            conversation.getPatientId(),
            AuditOutcome.SUCCESS));

    return new DownloadableAttachment(attachment, storage.read(attachment.getStorageKey()));
  }

  @Transactional(readOnly = true)
  public Attachment require(UUID attachmentId, UUID userId) {
    Attachment attachment = attachments.findById(attachmentId).orElseThrow(NotFoundException::new);
    conversations.requireParticipant(attachment.getConversationId(), userId);
    return attachment;
  }

  /** Reads the stream, refusing anything over the limit rather than truncating it silently. */
  private static byte[] readAtMost(InputStream content, long maxBytes) {
    try {
      byte[] bytes = content.readNBytes(Math.toIntExact(maxBytes) + 1);
      if (bytes.length > maxBytes) {
        throw MessagingErrors.attachmentTooLarge(maxBytes);
      }
      return bytes;
    } catch (IOException e) {
      throw new UncheckedIOException("Could not read the upload", e);
    }
  }
}
