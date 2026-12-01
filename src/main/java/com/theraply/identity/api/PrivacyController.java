package com.theraply.identity.api;

import com.theraply.identity.application.PrivacyService;
import com.theraply.shared.ratelimit.RateLimited;
import com.theraply.shared.security.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import java.util.List;
import java.util.Map;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * A person's rights over their own data (N12).
 *
 * <p>Everything here acts on the caller's own account — there is no path parameter, because there
 * is no such thing as exporting someone else's data. An administrator has no route here either: a
 * subject access request is answered to the subject.
 */
@RestController
@RequestMapping("/api/v1/me")
@PreAuthorize("isAuthenticated()")
@Validated
@Tag(name = "My data")
class PrivacyController {

  @Schema(
      description =
          "Everything the platform holds about you, section by section, plus a plain statement of "
              + "what is not in it and why.")
  record ExportResponse(
      String generatedAt,
      Map<String, List<Map<String, Object>>> sections,
      List<String> notIncluded) {

    /** N7: never summarise an export into a log line. */
    @Override
    public String toString() {
      return "ExportResponse[sections=" + sections.size() + "]";
    }
  }

  @Schema(description = "Confirmation that the account is to be erased. Cannot be undone.")
  record ErasureRequest(
      @NotBlank @Pattern(regexp = "ERASE MY ACCOUNT", message = "must be exactly: ERASE MY ACCOUNT")
          String confirmation) {}

  record ErasureResponse(String completedAt, Map<String, Integer> removed, List<String> retained) {}

  private final PrivacyService privacy;

  PrivacyController(PrivacyService privacy) {
    this.privacy = privacy;
  }

  @GetMapping("/export")
  @RateLimited(value = "export", scope = RateLimited.Scope.USER)
  @Operation(
      summary = "Export my data",
      description =
          "Built on demand and never stored. Includes your own writing, your conversations and a "
              + "log of who has accessed your data.")
  ExportResponse export() {
    PrivacyService.Export export = privacy.export(CurrentUser.require().id());
    return new ExportResponse(
        export.generatedAt().toString(), export.sections(), export.notIncluded());
  }

  @GetMapping("/privacy-requests")
  @Operation(summary = "My previous export and erasure requests")
  List<Map<String, Object>> history() {
    return privacy.history(CurrentUser.require().id());
  }

  @DeleteMapping("/account")
  @RateLimited(value = "export", scope = RateLimited.Scope.USER)
  @Operation(
      summary = "Erase my account",
      description =
          "Irreversible. Your writing is deleted, your account is anonymised, and the response "
              + "says exactly what was kept and why. Export first if you want a copy.")
  ErasureResponse erase(@Valid @RequestBody ErasureRequest request) {
    PrivacyService.ErasureReport report = privacy.erase(CurrentUser.require().id());
    return new ErasureResponse(
        report.completedAt().toString(), report.removed(), report.retained());
  }
}
