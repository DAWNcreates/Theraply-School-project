package com.theraply.messaging.application;

import java.util.LinkedHashSet;
import java.util.Set;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Limits for messaging (N8).
 *
 * @param maxAttachmentBytes the largest file that may be uploaded
 * @param allowedMimeTypes an allowlist, never a blocklist: a blocklist is a list of the attacks
 *     someone already thought of
 * @param maxMessageLength the longest text message
 * @param pageSize how many messages one page returns
 * @param maxSearchResults the cap on one search
 * @param minSearchQueryLength short queries match almost everything and cost the most
 * @param storageDirectory where the local file-storage adapter keeps attachments
 */
@ConfigurationProperties("theraply.messaging")
public record MessagingProperties(
    long maxAttachmentBytes,
    Set<String> allowedMimeTypes,
    int maxMessageLength,
    int pageSize,
    int maxSearchResults,
    int minSearchQueryLength,
    String storageDirectory) {

  public MessagingProperties {
    maxAttachmentBytes = maxAttachmentBytes <= 0 ? 20L * 1024 * 1024 : maxAttachmentBytes;
    allowedMimeTypes =
        allowedMimeTypes == null || allowedMimeTypes.isEmpty()
            ? Set.of(
                "image/jpeg",
                "image/png",
                "image/webp",
                "application/pdf",
                "audio/mpeg",
                "audio/mp4",
                "audio/ogg",
                "audio/webm")
            : new LinkedHashSet<>(allowedMimeTypes);
    maxMessageLength = maxMessageLength <= 0 ? 8000 : maxMessageLength;
    pageSize = pageSize <= 0 ? 50 : pageSize;
    maxSearchResults = maxSearchResults <= 0 ? 100 : maxSearchResults;
    minSearchQueryLength = minSearchQueryLength <= 0 ? 2 : minSearchQueryLength;
    storageDirectory =
        storageDirectory == null || storageDirectory.isBlank()
            ? "./target/attachments"
            : storageDirectory;
  }

  public boolean allows(String mimeType) {
    return mimeType != null
        && allowedMimeTypes.contains(mimeType.toLowerCase(java.util.Locale.ROOT));
  }
}
