package com.theraply.shared.crypto;

public class EncryptionException extends RuntimeException {

  private static final long serialVersionUID = 1L;

  public EncryptionException(String message, Throwable cause) {
    super(message, cause);
  }
}
