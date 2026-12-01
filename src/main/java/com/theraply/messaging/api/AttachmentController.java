package com.theraply.messaging.api;

import com.theraply.messaging.api.MessagingDtos.AttachmentResponse;
import com.theraply.messaging.application.AttachmentService;
import com.theraply.shared.ratelimit.RateLimited;
import com.theraply.shared.security.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.UUID;
import org.springframework.core.io.InputStreamResource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/**
 * Attachments and voice messages (section 5.7).
 *
 * <p>A download is authorised against the conversation the file belongs to, so a leaked id is not
 * enough. Files are served with {@code Content-Disposition: attachment} and a neutral content type
 * decided by the server, never the browser-sniffable one the uploader claimed — an HTML file
 * rendered inline from our own origin would be stored cross-site scripting.
 */
@RestController
@RequestMapping("/api/v1/attachments")
@PreAuthorize("hasAnyRole('PATIENT','THERAPIST')")
@Validated
@Tag(name = "Attachments")
class AttachmentController {

  private final AttachmentService attachments;

  AttachmentController(AttachmentService attachments) {
    this.attachments = attachments;
  }

  @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  @ResponseStatus(HttpStatus.CREATED)
  @RateLimited(value = "attachment-upload", scope = RateLimited.Scope.USER)
  @Operation(
      summary = "Upload a file or voice message",
      description =
          "Scanned before it is stored. The response says whether it is downloadable yet; a file "
              + "that has not been cleared is never served.")
  AttachmentResponse upload(
      @RequestParam UUID conversationId,
      @RequestParam MultipartFile file,
      @RequestParam(required = false) @Min(1) @Max(7200) Integer durationSeconds) {

    try {
      return AttachmentResponse.of(
          attachments.upload(
              conversationId,
              CurrentUser.require().id(),
              file.getInputStream(),
              file.getOriginalFilename(),
              file.getContentType(),
              file.getSize(),
              durationSeconds));
    } catch (IOException e) {
      throw new UncheckedIOException("Could not read the upload", e);
    }
  }

  @GetMapping("/{attachmentId}")
  @Operation(summary = "Metadata for one attachment")
  AttachmentResponse metadata(@PathVariable UUID attachmentId) {
    return AttachmentResponse.of(attachments.require(attachmentId, CurrentUser.require().id()));
  }

  @GetMapping("/{attachmentId}/content")
  @Operation(summary = "Download the file")
  ResponseEntity<InputStreamResource> content(@PathVariable UUID attachmentId) {
    AttachmentService.DownloadableAttachment found =
        attachments.download(attachmentId, CurrentUser.require().id());

    return ResponseEntity.ok()
        // Deliberately not the uploader's declared type: served as an opaque download so nothing
        // is ever rendered inline from this origin.
        .contentType(MediaType.APPLICATION_OCTET_STREAM)
        .header("Content-Disposition", "attachment; filename=\"attachment\"")
        .header("X-Content-Type-Options", "nosniff")
        .header("Cache-Control", "no-store")
        .body(new InputStreamResource(found.content()));
  }
}
