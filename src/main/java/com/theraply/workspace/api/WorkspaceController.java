package com.theraply.workspace.api;

import com.theraply.shared.security.CurrentUser;
import com.theraply.workspace.application.WorkspaceService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Read models for the therapist app (section 5.11).
 *
 * <p>Therapists only, and always their own caseload — the therapist comes from the token, so there
 * is no id to substitute. A patient who is not theirs is 404.
 *
 * <p>Every section of a patient workspace is gated on its own care scope independently: revoking a
 * scope makes that section disappear rather than turning the whole page into an error. There is no
 * link to private notes here, because a note belongs to the therapist who wrote it and is fetched
 * from the clinical module under its own policy (N2).
 */
@RestController
@RequestMapping("/api/v1/workspace")
@PreAuthorize("hasRole('THERAPIST')")
@Tag(name = "Therapist workspace")
class WorkspaceController {

  private final WorkspaceService workspace;

  WorkspaceController(WorkspaceService workspace) {
    this.workspace = workspace;
  }

  @GetMapping("/dashboard")
  @Operation(
      summary = "My dashboard",
      description =
          "Today's and upcoming sessions, unread messages, and patients requiring attention. "
              + "Every attention item states the rule that produced it; nothing is inferred.")
  WorkspaceService.Dashboard dashboard() {
    return workspace.dashboard(CurrentUser.require().id());
  }

  @GetMapping("/patients")
  @Operation(summary = "My caseload, with each patient's granted scopes and attention flags")
  List<WorkspaceService.PatientSummary> patients() {
    return workspace.caseload(CurrentUser.require().id());
  }

  @GetMapping("/patients/{patientId}")
  @Operation(
      summary = "One patient's workspace",
      description =
          "Each section is present only if the patient granted its scope, so a revoked scope "
              + "removes the section rather than erroring.")
  WorkspaceService.PatientWorkspace patient(@PathVariable UUID patientId) {
    return workspace.patient(CurrentUser.require().id(), patientId);
  }
}
