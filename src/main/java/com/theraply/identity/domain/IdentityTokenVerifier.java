package com.theraply.identity.domain;

import com.theraply.identity.domain.ExternalIdentity.Provider;
import java.util.Optional;

/**
 * Verifies a Google or Apple ID token. A real adapter checks the signature against the provider's
 * JWKS, the audience and the expiry; the demo adapter is a fake.
 */
public interface IdentityTokenVerifier {

  /**
   * @return the verified identity, or empty when the token is invalid. Never throw the provider's
   *     error details to the caller (N7).
   */
  Optional<VerifiedIdentity> verify(Provider provider, String idToken);

  /**
   * @param subject the provider's stable user id
   * @param email may be absent (Apple private relay), in which case the caller must ask for one
   * @param emailVerified whether the provider asserts the address
   */
  record VerifiedIdentity(Provider provider, String subject, String email, boolean emailVerified) {

    /** Never print the subject or the address. */
    @Override
    public String toString() {
      return "VerifiedIdentity[provider=" + provider + "]";
    }
  }
}
