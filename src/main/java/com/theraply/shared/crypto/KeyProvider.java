package com.theraply.shared.crypto;

import javax.crypto.SecretKey;

/**
 * Source of data-encryption keys. The key id is stored with every ciphertext so keys can be
 * rotated: new values are written with {@link #activeKeyId()}, old values are still readable
 * through {@link #key(String)}. A KMS-backed implementation can replace the built-in ones without
 * touching callers.
 */
public interface KeyProvider {

  String activeKeyId();

  /** Returns the AES-256 key for the id, or throws {@link UnknownKeyException}. */
  SecretKey key(String keyId);
}
