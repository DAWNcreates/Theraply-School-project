package com.theraply.identity.infra;

import java.util.Map;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.DelegatingPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

/**
 * Argon2id for passwords and OTP codes (ADR-0004).
 *
 * <p>The encoder is delegating, so hashes carry an algorithm prefix and can be upgraded later
 * without invalidating existing ones. Parameters are Spring Security's current defaults; they must
 * be re-tuned against production hardware (TODO(phase-11): benchmark and record the numbers).
 */
@Configuration(proxyBeanMethods = false)
class PasswordConfig {

  @Bean
  PasswordEncoder passwordEncoder() {
    Argon2PasswordEncoder argon2 = Argon2PasswordEncoder.defaultsForSpringSecurity_v5_8();
    DelegatingPasswordEncoder delegating =
        new DelegatingPasswordEncoder("argon2", Map.of("argon2", argon2));
    // Hashes written before a future algorithm change still verify.
    delegating.setDefaultPasswordEncoderForMatches(
        PasswordEncoderFactories.createDelegatingPasswordEncoder());
    return delegating;
  }
}
