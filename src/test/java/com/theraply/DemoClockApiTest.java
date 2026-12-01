package com.theraply;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.qameta.allure.TmsLink;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/** The demo clock over HTTP, written test-first: see tests/docs/reports/tdd.md. */
@AutoConfigureMockMvc
@TestPropertySource(
    properties = {
      "theraply.demo.seeding-enabled=true",
      "theraply.identity.bootstrap-admin.email=demo-bootstrap-admin@example.test",
      "theraply.identity.bootstrap-admin.password=demo-admin-password-2026"
    })
@TmsLink("TC-API-NF-006")
@DisplayName("TC-API-NF-006 Demo clock API")
class DemoClockApiTest extends AbstractIntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired Clock clock;

  @AfterEach
  void backToRealTime() throws Exception {
    mvc.perform(delete("/api/v1/demo/clock"));
  }

  @Test
  @DisplayName("TC-API-NF-006 the application clock is the demo clock, at real time by default")
  void startsAtRealTime() throws Exception {
    assertThat(clock).isInstanceOf(DemoClock.class);
    mvc.perform(get("/api/v1/demo/clock"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.offset").value("PT0S"));
  }

  @Test
  @DisplayName("TC-API-NF-006 advancing moves every service's time forward")
  void advanceMovesTime() throws Exception {
    Instant before = clock.instant();

    mvc.perform(
            post("/api/v1/demo/clock")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"advanceBy\":\"PT48H\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.offset").value("PT48H"));

    assertThat(Duration.between(before, clock.instant()))
        .isGreaterThanOrEqualTo(Duration.ofHours(48));
  }

  @Test
  @DisplayName("TC-API-NF-006 a backward or empty advance is a 400 problem")
  void invalidAdvanceIsRejected() throws Exception {
    for (String body : new String[] {"{\"advanceBy\":\"PT-1H\"}", "{}"}) {
      mvc.perform(post("/api/v1/demo/clock").contentType(MediaType.APPLICATION_JSON).content(body))
          .andExpect(status().isBadRequest())
          .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON));
    }
    mvc.perform(get("/api/v1/demo/clock")).andExpect(jsonPath("$.offset").value("PT0S"));
  }

  @Test
  @DisplayName("TC-API-NF-006 reset returns to real time")
  void resetReturnsToRealTime() throws Exception {
    mvc.perform(
        post("/api/v1/demo/clock")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"advanceBy\":\"P2D\"}"));

    mvc.perform(delete("/api/v1/demo/clock"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.offset").value("PT0S"));
  }
}
