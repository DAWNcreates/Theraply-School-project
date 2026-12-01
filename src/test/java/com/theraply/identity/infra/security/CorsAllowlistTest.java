package com.theraply.identity.infra.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.theraply.AbstractIntegrationTest;
import com.theraply.shared.security.CorsProperties;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

@AutoConfigureMockMvc
@TestPropertySource(properties = "theraply.security.cors.allowed-origins=https://app.example.test")
class CorsAllowlistTest extends AbstractIntegrationTest {

  @Autowired MockMvc mvc;

  @Test
  void listedOriginIsAllowedWithoutCredentials() throws Exception {
    mvc.perform(
            options("/api/v1/anything")
                .header("Origin", "https://app.example.test")
                .header("Access-Control-Request-Method", "POST")
                .header("Access-Control-Request-Headers", "Authorization,Idempotency-Key"))
        .andExpect(status().isOk())
        .andExpect(header().string("Access-Control-Allow-Origin", "https://app.example.test"))
        .andExpect(header().doesNotExist("Access-Control-Allow-Credentials"));
  }

  @Test
  void unlistedOriginIsRefused() throws Exception {
    mvc.perform(
            options("/api/v1/anything")
                .header("Origin", "https://evil.example")
                .header("Access-Control-Request-Method", "POST"))
        .andExpect(status().isForbidden())
        .andExpect(header().doesNotExist("Access-Control-Allow-Origin"));
  }

  @Test
  void wildcardOriginsAreRejectedAtStartup() {
    assertThatThrownBy(() -> new CorsProperties(List.of("*")))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("wildcards");
    assertThatThrownBy(() -> new CorsProperties(List.of("https://*.example.test")))
        .isInstanceOf(IllegalStateException.class);
    assertThat(new CorsProperties(null).allowedOrigins()).isEmpty();
  }
}
