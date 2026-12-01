package com.theraply.patients;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.theraply.AbstractIntegrationTest;
import com.theraply.support.ApiTestClient;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.ObjectMapper;

/** Resumable onboarding and the profile snapshot matching will consume (section 5.2). */
@AutoConfigureMockMvc
class OnboardingFlowTest extends AbstractIntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;
  @Autowired JdbcTemplate jdbc;
  @Autowired PatientsApi patients;

  private ApiTestClient api;
  private ApiTestClient.Account patient;

  @BeforeEach
  void setUp() throws Exception {
    api = new ApiTestClient(mvc, mapper);
    patient = api.registerPatient();
  }

  private ResultActions step(OnboardingStep step, String body) throws Exception {
    return mvc.perform(
        patch("/api/v1/patients/me/onboarding/{step}", step.name())
            .header("Authorization", api.bearer(patient))
            .contentType(MediaType.APPLICATION_JSON)
            .content(body));
  }

  /** Answers every required step; CULTURAL_CONTEXT is deliberately left out. */
  private void answerRequiredSteps() throws Exception {
    step(OnboardingStep.ABOUT_YOU, "{\"ageRange\":\"AGE_25_34\"}").andExpect(status().isOk());
    step(
            OnboardingStep.CONCERNS,
            "{\"concerns\":[\"ANXIETY\",\"SLEEP\"],\"goalNotes\":\"I want to sleep through the night.\"}")
        .andExpect(status().isOk());
    step(OnboardingStep.GOALS, "{\"goals\":[\"IMPROVE_SLEEP\",\"MANAGE_ANXIETY\"]}")
        .andExpect(status().isOk());
    step(
            OnboardingStep.THERAPIST_PREFERENCES,
            """
            {"preferredGender":"FEMALE","genderStrength":"PREFER","languages":["fr","en"],
             "languageStrength":"MUST","approaches":["CBT"]}
            """)
        .andExpect(status().isOk());
    step(
            OnboardingStep.SESSION_PREFERENCES,
            "{\"formats\":[\"VIDEO\",\"TEXT\"],\"communicationStyle\":\"GENTLE\"}")
        .andExpect(status().isOk());
  }

  private ResultActions complete() throws Exception {
    return mvc.perform(
        post("/api/v1/patients/me/onboarding/complete")
            .header("Authorization", api.bearer(patient)));
  }

  @Test
  void anEmptyProfileListsEverythingThatStillNeedsAnswering() throws Exception {
    mvc.perform(get("/api/v1/patients/me/profile").header("Authorization", api.bearer(patient)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.onboardingComplete").value(false))
        .andExpect(jsonPath("$.remainingSteps.length()").value(5));
  }

  @Test
  void stepsAreSavedIndependentlyAndTheFlowResumes() throws Exception {
    step(OnboardingStep.ABOUT_YOU, "{\"ageRange\":\"AGE_35_44\"}").andExpect(status().isOk());
    step(OnboardingStep.GOALS, "{\"goals\":[\"PROCESS_GRIEF\"]}").andExpect(status().isOk());

    mvc.perform(get("/api/v1/patients/me/profile").header("Authorization", api.bearer(patient)))
        .andExpect(jsonPath("$.ageRange").value("AGE_35_44"))
        .andExpect(jsonPath("$.goals[0]").value("PROCESS_GRIEF"))
        .andExpect(jsonPath("$.completedSteps.ABOUT_YOU").exists())
        .andExpect(jsonPath("$.completedSteps.GOALS").exists())
        .andExpect(jsonPath("$.remainingSteps.length()").value(3));
  }

  @Test
  void aStepCanBeRevisitedAndOverwritten() throws Exception {
    step(OnboardingStep.CONCERNS, "{\"concerns\":[\"STRESS\"]}").andExpect(status().isOk());
    step(OnboardingStep.CONCERNS, "{\"concerns\":[\"GRIEF\",\"TRAUMA\"]}")
        .andExpect(status().isOk());

    mvc.perform(get("/api/v1/patients/me/profile").header("Authorization", api.bearer(patient)))
        .andExpect(jsonPath("$.concerns.length()").value(2))
        .andExpect(
            jsonPath("$.concerns", org.hamcrest.Matchers.containsInAnyOrder("GRIEF", "TRAUMA")));
  }

  @Test
  void onboardingCannotBeCompletedWhileStepsAreMissing() throws Exception {
    step(OnboardingStep.ABOUT_YOU, "{\"ageRange\":\"AGE_25_34\"}");

    complete()
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.code").value("onboarding-incomplete"))
        .andExpect(jsonPath("$.remainingSteps").isArray());
  }

  @Test
  void completingOnboardingProducesASnapshotMatchingCanConsume() throws Exception {
    answerRequiredSteps();

    complete().andExpect(status().isOk()).andExpect(jsonPath("$.onboardingComplete").value(true));

    assertThat(patients.hasCompletedOnboarding(patient.userId())).isTrue();
    PatientProfileSnapshot snapshot = patients.currentSnapshot(patient.userId()).orElseThrow();
    assertThat(snapshot.patientId()).isEqualTo(patient.userId());
    assertThat(snapshot.concerns())
        .containsExactlyInAnyOrder(
            com.theraply.shared.vocabulary.Vocabularies.Concern.ANXIETY,
            com.theraply.shared.vocabulary.Vocabularies.Concern.SLEEP);
    assertThat(snapshot.preferredLanguages()).containsExactlyInAnyOrder("fr", "en");
    assertThat(snapshot.languageStrength())
        .isEqualTo(com.theraply.shared.vocabulary.Vocabularies.PreferenceStrength.MUST);
    assertThat(snapshot.goalNotes()).isEqualTo("I want to sleep through the night.");
  }

  @Test
  void editingAfterCompletionTakesAFreshSnapshotSoOldRunsStayReproducible() throws Exception {
    answerRequiredSteps();
    complete().andExpect(status().isOk());

    step(OnboardingStep.CONCERNS, "{\"concerns\":[\"DEPRESSION\"]}").andExpect(status().isOk());

    Integer snapshots =
        jdbc.queryForObject(
            "select count(*) from patient_profile_snapshot where patient_id = ?",
            Integer.class,
            patient.userId());
    assertThat(snapshots).isEqualTo(2);
    assertThat(patients.currentSnapshot(patient.userId()).orElseThrow().concerns())
        .containsExactly(com.theraply.shared.vocabulary.Vocabularies.Concern.DEPRESSION);
  }

  @Test
  void specialCategoryAnswersAreStoredOnlyWithAnExplicitOptIn() throws Exception {
    step(
            OnboardingStep.CULTURAL_CONTEXT,
            """
            {"specialCategoryOptIn":false,"culturalPreferences":"should not be kept",
             "religiousConsiderations":"should not be kept"}
            """)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.specialCategoryOptIn").value(false))
        .andExpect(jsonPath("$.culturalPreferences").doesNotExist())
        .andExpect(jsonPath("$.religiousConsiderations").doesNotExist());

    step(
            OnboardingStep.CULTURAL_CONTEXT,
            """
            {"specialCategoryOptIn":true,"culturalPreferences":"Prefers a therapist familiar with my background",
             "religiousConsiderations":"Observant"}
            """)
        .andExpect(jsonPath("$.specialCategoryOptIn").value(true))
        .andExpect(
            jsonPath("$.culturalPreferences")
                .value("Prefers a therapist familiar with my background"));
  }

  @Test
  void specialCategoryAnswersAreEncryptedAtRest() throws Exception {
    step(
        OnboardingStep.CULTURAL_CONTEXT,
        """
        {"specialCategoryOptIn":true,"culturalPreferences":"a-very-distinctive-cultural-answer",
         "religiousConsiderations":"a-very-distinctive-religious-answer"}
        """);

    String stored =
        jdbc.queryForObject(
            "select coalesce(cultural_preferences, '') || coalesce(religious_considerations, '') "
                + "from patient_profile where user_id = ?",
            String.class,
            patient.userId());

    assertThat(stored)
        .doesNotContain("a-very-distinctive-cultural-answer")
        .doesNotContain("a-very-distinctive-religious-answer")
        .contains("enc:v1:");
  }

  @Test
  void optingOutAfterwardsDeletesTheStoredAnswers() throws Exception {
    step(
        OnboardingStep.CULTURAL_CONTEXT,
        "{\"specialCategoryOptIn\":true,\"culturalPreferences\":\"kept for now\"}");

    step(OnboardingStep.CULTURAL_CONTEXT, "{\"specialCategoryOptIn\":false}")
        .andExpect(status().isOk());

    String stored =
        jdbc.queryForObject(
            "select cultural_preferences from patient_profile where user_id = ?",
            String.class,
            patient.userId());
    assertThat(stored).isNull();
  }

  @Test
  void theSnapshotOmitsSpecialCategoryAnswersWithoutOptIn() throws Exception {
    answerRequiredSteps();
    step(
        OnboardingStep.CULTURAL_CONTEXT,
        "{\"specialCategoryOptIn\":true,\"culturalPreferences\":\"opted in for now\"}");
    complete();
    assertThat(patients.currentSnapshot(patient.userId()).orElseThrow().culturalPreferences())
        .isEqualTo("opted in for now");

    step(OnboardingStep.CULTURAL_CONTEXT, "{\"specialCategoryOptIn\":false}");

    PatientProfileSnapshot latest = patients.currentSnapshot(patient.userId()).orElseThrow();
    assertThat(latest.specialCategoryOptIn()).isFalse();
    assertThat(latest.culturalPreferences()).isNull();
  }

  @Test
  void anotherPatientsProfileIsUnreachableBecauseTheIdComesFromTheToken() throws Exception {
    ApiTestClient.Account other = api.registerPatient();
    step(OnboardingStep.ABOUT_YOU, "{\"ageRange\":\"AGE_55_64\"}");

    mvc.perform(get("/api/v1/patients/me/profile").header("Authorization", api.bearer(other)))
        .andExpect(jsonPath("$.patientId").value(other.userId().toString()))
        .andExpect(jsonPath("$.ageRange").doesNotExist());
  }

  @Test
  void aTherapistHasNoPatientProfile() throws Exception {
    ApiTestClient.Account therapist = api.registerTherapist();

    mvc.perform(get("/api/v1/patients/me/profile").header("Authorization", api.bearer(therapist)))
        .andExpect(status().isForbidden());
  }

  @Test
  void anUnknownStepIsRejected() throws Exception {
    mvc.perform(
            patch("/api/v1/patients/me/onboarding/{step}", "NOT_A_STEP")
                .header("Authorization", api.bearer(patient))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
        .andExpect(status().isBadRequest());
  }

  @Test
  void anUnknownVocabularyTermIsRejected() throws Exception {
    step(OnboardingStep.CONCERNS, "{\"concerns\":[\"NOT_A_CONCERN\"]}")
        .andExpect(status().isBadRequest());
  }

  @Test
  void theSnapshotIsNotVisibleToAnotherPatientThroughTheModuleApi() throws Exception {
    ApiTestClient.Account other = api.registerPatient();
    answerRequiredSteps();
    complete();

    assertThat(patients.currentSnapshot(other.userId())).isEmpty();
    assertThat(patients.currentSnapshot(UUID.randomUUID())).isEmpty();
  }
}
