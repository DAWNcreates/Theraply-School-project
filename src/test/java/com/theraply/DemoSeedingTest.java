package com.theraply;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/**
 * The demo platform seeds, and what it seeds is obviously synthetic (section 7).
 *
 * <p>The second half of that sentence is the part worth testing: a demo of a mental-health product
 * that contains realistic-looking patient writing is a liability, and a screenshot of it is worse.
 */
@AutoConfigureMockMvc
@TestPropertySource(
    properties = {
      "theraply.demo.seeding-enabled=true",
      // The seeder needs the administrator the demo profile bootstraps; the test profile has none.
      "theraply.identity.bootstrap-admin.email=demo-bootstrap-admin@example.test",
      "theraply.identity.bootstrap-admin.password=demo-admin-password-2026"
    })
class DemoSeedingTest extends AbstractIntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired DemoDataSeeder seeder;
  @Autowired JdbcTemplate jdbc;

  /**
   * Seeding twice leaves one platform, not two. (The class shares a database, so another test may
   * have seeded first; that is the point — the second call must be the no-op either way.)
   */
  @Test
  void seedingBuildsAPlatformAndRunningItTwiceChangesNothing() {
    seeder.seed();
    long therapists = count("demo-therapist-%");
    long patients = count("demo-patient-%");

    String second = seeder.seed();

    assertThat(therapists).isEqualTo(15);
    assertThat(patients).isEqualTo(40);
    assertThat(second).contains("already present");
    assertThat(count("demo-therapist-%")).isEqualTo(therapists);
    assertThat(count("demo-patient-%")).isEqualTo(patients);
  }

  @Test
  void everyDemoAccountUsesAReservedTestDomain() {
    seeder.seed();

    Long outside =
        jdbc.queryForObject(
            "select count(*) from users where email like 'demo-%' and email not like '%@example.test'",
            Long.class);

    assertThat(outside).isZero();
  }

  @Test
  void thereAreTherapistsAtDifferentVerificationStates() {
    seeder.seed();

    Long verified =
        jdbc.queryForObject(
            "select count(*) from therapist_profile where verification_status = 'VERIFIED'",
            Long.class);
    Long pending =
        jdbc.queryForObject(
            "select count(*) from therapist_profile where verification_status = 'PENDING'",
            Long.class);

    assertThat(verified).isPositive();
    assertThat(pending).as("a demo that only shows the happy path shows nothing").isPositive();
  }

  @Test
  void patientsExistAtEveryStageOfTheJourney() {
    seeder.seed();

    Long withCheckIns =
        jdbc.queryForObject("select count(distinct patient_id) from check_in", Long.class);
    Long withJournals =
        jdbc.queryForObject("select count(distinct patient_id) from journal_entry", Long.class);
    Long inCare =
        jdbc.queryForObject(
            "select count(*) from care_relationship where status = 'ACTIVE'", Long.class);
    Long conversations = jdbc.queryForObject("select count(*) from conversation", Long.class);

    assertThat(withJournals).isPositive();
    assertThat(withCheckIns).isPositive();
    assertThat(inCare).isPositive();
    assertThat(conversations).isPositive();
  }

  @Test
  void theLibraryHasPublishedItemsInBothLanguages() {
    seeder.seed();

    Long english =
        jdbc.queryForObject(
            "select count(*) from content_item where language = 'en' and status = 'PUBLISHED'",
            Long.class);
    Long french =
        jdbc.queryForObject(
            "select count(*) from content_item where language = 'fr' and status = 'PUBLISHED'",
            Long.class);

    assertThat(english).isPositive();
    assertThat(french).isPositive();
  }

  /**
   * A demo account must be able to sign in with the documented password, or the demo is useless.
   */
  @Test
  void aSeededAccountCanSignIn() throws Exception {
    seeder.seed();

    mvc.perform(
            post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"email\":\"demo-patient-04@example.test\",\"password\":\"%s\"}"
                        .formatted(DemoDataSeeder.DEMO_PASSWORD)))
        .andExpect(status().isOk());
  }

  @Test
  void theDemoResetEndpointIsReachableWithoutSigningIn() throws Exception {
    mvc.perform(post("/api/v1/demo/seed")).andExpect(status().isOk());
  }

  private long count(String pattern) {
    Long value =
        jdbc.queryForObject(
            "select count(*) from users where email like ?", Long.class, pattern + "@example.test");
    return value == null ? 0 : value;
  }
}
