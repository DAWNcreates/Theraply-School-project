package com.theraply.identity.infra.jwt;

import java.security.interfaces.RSAPrivateKey;
import java.security.interfaces.RSAPublicKey;

/** The asymmetric key pair used to sign and verify access tokens, identified by {@code kid}. */
public interface JwtKeySource {

  String keyId();

  RSAPrivateKey privateKey();

  RSAPublicKey publicKey();
}
