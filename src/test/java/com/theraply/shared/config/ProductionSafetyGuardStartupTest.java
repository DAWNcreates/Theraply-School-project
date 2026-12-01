package com.theraply.shared.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.theraply.TestcontainersConfiguration;
import com.theraply.TheraplyApplication;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.core.env.MapPropertySource;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * Boots the real application under the {@code prod} profile: a dev-only or demo configuration must
 * be refused, a proper production configuration must start.
 */
class ProductionSafetyGuardStartupTest {

  private static PostgreSQLContainer db;

  @BeforeAll
  static void startDatabase() {
    db =
        new PostgreSQLContainer(
            DockerImageName.parse(TestcontainersConfiguration.IMAGE)
                .asCompatibleSubstituteFor("postgres"));
    db.start();
  }

  @AfterAll
  static void stopDatabase() {
    db.stop();
  }

  private static String pem(String label, byte[] der) {
    return "-----BEGIN "
        + label
        + "-----\n"
        + Base64.getMimeEncoder(64, "\n".getBytes()).encodeToString(der)
        + "\n-----END "
        + label
        + "-----";
  }

  /** A complete, correct production configuration (no fakes, real key material, no seeding). */
  private static Map<String, Object> validProdConfiguration() throws Exception {
    KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
    generator.initialize(2048);
    KeyPair pair = generator.generateKeyPair();

    Map<String, Object> config = new HashMap<>();
    config.put("server.port", "0");
    config.put("spring.main.banner-mode", "off");
    config.put("DB_URL", db.getJdbcUrl());
    config.put("DB_USER", db.getUsername());
    config.put("DB_PASSWORD", db.getPassword());
    config.put("THERAPLY_CRYPTO_ACTIVE_KEY_ID", "k1");
    config.put("theraply.crypto.keys.k1", Base64.getEncoder().encodeToString(new byte[32]));
    config.put("THERAPLY_JWT_KEY_ID", "prod-1");
    config.put("THERAPLY_JWT_PRIVATE_KEY_PEM", pem("PRIVATE KEY", pair.getPrivate().getEncoded()));
    config.put("THERAPLY_JWT_PUBLIC_KEY_PEM", pem("PUBLIC KEY", pair.getPublic().getEncoded()));
    config.put("THERAPLY_CORS_ALLOWED_ORIGINS", "https://app.example.test");
    config.put("THERAPLY_AUDIT_IP_HASH_SALT", "a-real-secret-salt");
    return config;
  }

  private static ConfigurableApplicationContext runProd(Map<String, Object> overrides)
      throws Exception {
    Map<String, Object> config = validProdConfiguration();
    config.putAll(overrides);
    return new SpringApplicationBuilder(TheraplyApplication.class)
        .profiles("prod")
        // Highest precedence, so these beat application-prod.yml as real environment variables
        // would.
        .initializers(
            ctx ->
                ctx.getEnvironment()
                    .getPropertySources()
                    .addFirst(new MapPropertySource("startup-test", config)))
        .run();
  }

  @Test
  void refusesToStartWithDevKeysDemoSeedingAndDefaultSecrets() {
    Map<String, Object> misconfigured =
        Map.of(
            "theraply.crypto.provider", "dev",
            "theraply.security.jwt.source", "dev",
            "theraply.demo.seeding-enabled", "true",
            "theraply.audit.ip-hash-salt", "");

    assertThatThrownBy(() -> runProd(misconfigured))
        .satisfies(
            e -> {
              Throwable cause = NestedExceptionUtils.getMostSpecificCause(e);
              assertThat(cause).isInstanceOf(IllegalStateException.class);
              assertThat(cause.getMessage())
                  .contains("ProductionSafetyGuard refused to start")
                  .contains("DevKeyProvider")
                  .contains("DevJwtKeySource")
                  .contains("Demo data seeding is enabled")
                  .contains("ip-hash-salt");
            });
  }

  @Test
  void startsWithAProperProductionConfiguration() throws Exception {
    try (ConfigurableApplicationContext context = runProd(Map.of())) {
      assertThat(context.getBeansOfType(NonProductionComponent.class)).isEmpty();
      assertThat(context.getBean(ProductionSafetyGuard.class).violations()).isEmpty();
    }
  }
}
