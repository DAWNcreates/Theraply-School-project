package com.theraply.messaging.domain;

import java.io.InputStream;

/**
 * Malware scanning for uploads (section 5.7).
 *
 * <p>Fails closed: an implementation that cannot reach its scanner returns {@link
 * Attachment.ScanStatus#FAILED}, and a file that has not been found clean is never served (N13).
 */
public interface ScanPort {

  Attachment.ScanStatus scan(InputStream content);
}
