package com.theraply.messaging.infra;

import com.theraply.messaging.domain.FileStoragePort;
import com.theraply.shared.privacy.PersonalDataContributor;
import java.time.Clock;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * The person's conversations (N12).
 *
 * <p>Export gives them their own conversations in full, both sides: a conversation they took part
 * in is theirs to have, and half a conversation is not a record of anything.
 *
 * <p>Erasure is narrower on purpose. Their own messages are redacted to a tombstone and their
 * uploads are deleted from storage, but the therapist's own words are not removed from the
 * therapist's record. Whether a therapist's side of a conversation is part of a clinical record
 * that must be retained is a legal question, not an engineering one — docs/OPEN_QUESTIONS.md #7.
 */
@Component
class MessagingPersonalData implements PersonalDataContributor {

  private static final Logger log = LoggerFactory.getLogger(MessagingPersonalData.class);

  private final MessageRepository messages;
  private final ConversationRepository conversations;
  private final AttachmentRepository attachments;
  private final FileStoragePort storage;
  private final JdbcClient jdbc;
  private final Clock clock;

  MessagingPersonalData(
      MessageRepository messages,
      ConversationRepository conversations,
      AttachmentRepository attachments,
      FileStoragePort storage,
      JdbcClient jdbc,
      Clock clock) {
    this.messages = messages;
    this.conversations = conversations;
    this.attachments = attachments;
    this.storage = storage;
    this.jdbc = jdbc;
    this.clock = clock;
  }

  @Override
  public String sectionName() {
    return "messages";
  }

  @Override
  @Transactional(readOnly = true)
  public List<Map<String, Object>> export(UUID userId) {
    List<Map<String, Object>> rows = new ArrayList<>();
    for (var conversation : conversations.findForUser(userId)) {
      for (var message : messages.findByConversationIdOrderBySentAtAsc(conversation.getId())) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("type", "message");
        row.put("conversationId", conversation.getId());
        row.put("messageId", message.getId());
        row.put("sentByMe", message.getSenderId().equals(userId));
        row.put("messageType", message.getType());
        row.put("body", message.getBody());
        row.put("attachmentId", message.getAttachmentId());
        row.put("sentAt", message.getSentAt());
        rows.add(row);
      }
    }
    return rows;
  }

  @Override
  @Transactional
  public Map<String, Integer> erase(UUID userId) {
    Map<String, Integer> done = new LinkedHashMap<>();

    // Written in SQL rather than through the entity on purpose: a message body is mapped
    // updatable = false because a sent message cannot be edited, and erasure should not be able to
    // weaken that for every other code path. This is the one exception, and it is visible.
    int redacted =
        jdbc.sql(
                """
                update message
                   set body = '', redacted_at = ?
                 where sender_id = ? and redacted_at is null
                """)
            .param(java.sql.Timestamp.from(clock.instant()))
            .param(userId)
            .update();
    done.put("messagesRedacted", redacted);

    var uploads = attachments.findByUploaderId(userId);
    int filesDeleted = 0;
    for (var attachment : uploads) {
      try {
        storage.delete(attachment.getStorageKey());
        filesDeleted++;
      } catch (RuntimeException e) {
        // The row goes either way: a file left behind in storage is a cleanup job, a row left
        // behind is a record of the person.
        log.warn("Attachment file could not be deleted during erasure: {}", attachment.getId());
      }
    }
    attachments.deleteAll(uploads);
    done.put("attachments", uploads.size());
    done.put("attachmentFiles", filesDeleted);
    return done;
  }
}
