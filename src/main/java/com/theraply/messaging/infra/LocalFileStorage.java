package com.theraply.messaging.infra;

import com.theraply.messaging.domain.FileStoragePort;
import com.theraply.shared.config.NonProductionComponent;
import com.theraply.shared.error.NotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * Stores attachments on local disk for demo and development. Active unless a real adapter is
 * selected with {@code theraply.integrations.file-storage}.
 *
 * <p>Keys are generated here and never derived from anything the uploader sent, so a file called
 * {@code ../../etc/passwd} is stored under a random UUID like any other. The resolved path is
 * checked against the root as well, because one guarantee about path traversal is not enough.
 */
@Component
@ConditionalOnProperty(
    name = "theraply.integrations.file-storage",
    havingValue = "local",
    matchIfMissing = true)
class LocalFileStorage implements FileStoragePort, NonProductionComponent {

  private final Path root;

  LocalFileStorage(
      @Value("${theraply.messaging.storage-directory:./target/attachments}") String directory) {
    this.root = Path.of(directory).toAbsolutePath().normalize();
  }

  @Override
  public StoredFile store(InputStream content, String contentType) {
    // Dated folders keep any one directory from growing without bound.
    String key = LocalDate.now(ZoneOffset.UTC) + "/" + UUID.randomUUID();
    Path target = resolve(key);
    try {
      Files.createDirectories(target.getParent());
      long written = Files.copy(content, target);
      return new StoredFile(key, written);
    } catch (IOException e) {
      throw new UncheckedIOException("Could not store the attachment", e);
    }
  }

  @Override
  public InputStream read(String storageKey) {
    Path source = resolve(storageKey);
    if (!Files.isRegularFile(source)) {
      throw new NotFoundException();
    }
    try {
      return Files.newInputStream(source);
    } catch (IOException e) {
      throw new UncheckedIOException("Could not read the attachment", e);
    }
  }

  @Override
  public void delete(String storageKey) {
    try {
      Files.deleteIfExists(resolve(storageKey));
    } catch (IOException e) {
      throw new UncheckedIOException("Could not delete the attachment", e);
    }
  }

  /** Refuses any key that escapes the storage root, whatever produced it. */
  private Path resolve(String storageKey) {
    Path candidate = root.resolve(storageKey).normalize();
    if (!candidate.startsWith(root)) {
      throw new IllegalArgumentException("Storage key escapes the storage root");
    }
    return candidate;
  }

  @Override
  public String describe() {
    return "LocalFileStorage (attachments on local disk at " + root + ")";
  }
}
