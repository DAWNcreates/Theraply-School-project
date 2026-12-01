package com.theraply.shared.crypto;

public class UnknownKeyException extends RuntimeException {

  private static final long serialVersionUID = 1L;

  public UnknownKeyException(String keyId) {
    super("No encryption key configured for key id '" + keyId + "'");
  }
}
