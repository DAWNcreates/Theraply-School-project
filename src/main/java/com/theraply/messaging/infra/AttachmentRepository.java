package com.theraply.messaging.infra;

import com.theraply.messaging.domain.Attachment;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AttachmentRepository extends JpaRepository<Attachment, UUID> {

  /** Everything one person uploaded, for erasure (N12). */
  java.util.List<Attachment> findByUploaderId(UUID uploaderId);
}
