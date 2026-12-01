package com.theraply.mbt;

import static org.assertj.core.api.Assertions.assertThat;

import io.qameta.allure.Allure;
import io.qameta.allure.TmsLink;
import java.nio.file.Files;
import java.nio.file.Path;
import org.graphwalker.java.annotation.GraphWalker;
import org.graphwalker.java.test.Result;
import org.graphwalker.java.test.TestExecutor;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Runs the appointment model with two generators (TEST_STRATEGY.md §9). */
class AppointmentModelTest {

  /**
   * Always heads for the nearest transition not yet covered, until all are: the short, systematic
   * walk. (GraphWalker's a_star only accepts a "reached element" stop condition.)
   */
  @GraphWalker(value = "quick_random(edge_coverage(100))", start = "e_Init")
  public static class EdgeCoverage extends AppointmentLifecycle {}

  /**
   * Random walk until every transition is covered. GraphWalker 4.3.3 takes no seed in the
   * annotation, so each run explores a different path; the step log is attached to the report.
   */
  @GraphWalker(value = "random(edge_coverage(100))", start = "e_Init")
  public static class RandomWalk extends AppointmentLifecycle {}

  @Test
  @TmsLink("TC-MBT-001")
  @DisplayName("TC-MBT-001 Appointment lifecycle — every transition covered (quick_random, edge_coverage(100))")
  void everyTransitionIsCovered() throws Exception {
    run(EdgeCoverage.class, "edge-coverage");
  }

  @Test
  @TmsLink("TC-MBT-002")
  @DisplayName("TC-MBT-002 Appointment lifecycle — random walk with invariants (random, edge_coverage(100))")
  void randomWalkKeepsTheInvariants() throws Exception {
    run(RandomWalk.class, "random");
  }

  private static void run(Class<? extends AppointmentLifecycle> generator, String name) throws Exception {
    TestExecutor executor = new TestExecutor(generator);
    Result result = executor.execute(true);
    String statistics = result.getResults().toString(2);
    Path out = Path.of("target", "mbt-" + name + ".json");
    Files.createDirectories(out.getParent());
    Files.writeString(out, statistics);
    Allure.addAttachment("GraphWalker statistics (" + name + ")", "application/json", statistics);
    Allure.addAttachment("Model", "application/json",
        Files.readString(Path.of("src/test/resources/com/theraply/mbt/Appointment.json")));

    assertThat(result.getErrors()).as("errors raised while walking the model").isEmpty();
    assertThat(result.getResults().getInt("edgeCoverage")).as("edge coverage %").isEqualTo(100);
    assertThat(result.getResults().getInt("vertexCoverage")).as("vertex coverage %").isEqualTo(100);
  }
}
