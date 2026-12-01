package com.theraply.identity.infra;

import com.theraply.identity.domain.ExternalIdentity.Provider;
import com.theraply.identity.domain.IdentityTokenVerifier;
import com.theraply.shared.config.NonProductionComponent;
import java.util.Optional;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * Accepts tokens of the form {@code fake|<subject>|<email>} so social sign-in can be demonstrated
 * offline. Anything else is rejected, exactly as an invalid signature would be. Active unless a
 * real adapter is selected with {@code theraply.integrations.identity-token-verifier}.
 */
@Component
@ConditionalOnProperty(
    name = "theraply.integrations.identity-token-verifier",
    havingValue = "fake",
    matchIfMissing = true)
class FakeIdentityTokenVerifier implements IdentityTokenVerifier, NonProductionComponent {

  private static final String PREFIX = "fake|";

  @Override
  public Optional<VerifiedIdentity> verify(Provider provider, String idToken) {
    if (idToken == null || !idToken.startsWith(PREFIX)) {
      return Optional.empty();
    }
    String[] parts = idToken.substring(PREFIX.length()).split("\\|", 2);
    if (parts.length != 2 || parts[0].isBlank() || parts[1].isBlank()) {
      return Optional.empty();
    }
    return Optional.of(new VerifiedIdentity(provider, parts[0], parts[1], true));
  }

  @Override
  public String describe() {
    return "FakeIdentityTokenVerifier (accepts unsigned 'fake|subject|email' tokens)";
  }
}
