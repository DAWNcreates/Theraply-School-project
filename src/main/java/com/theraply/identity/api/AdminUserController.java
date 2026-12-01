package com.theraply.identity.api;

import com.theraply.identity.UserStatus;
import com.theraply.identity.application.AdminUserService;
import com.theraply.identity.domain.User;
import com.theraply.shared.security.Role;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Account administration (section 5.16). Administrators only.
 *
 * <p>Deliberately metadata only: role, status, verification flags and timestamps. There is no date
 * of birth (only whether age was verified), no phone number (only whether it was verified), and no
 * route from here to anything a person wrote.
 */
@RestController
@RequestMapping("/api/v1/admin/users")
@PreAuthorize("hasRole('ADMIN')")
@Validated
@Tag(name = "Admin: users")
class AdminUserController {

  @Schema(description = "An account as an administrator sees it: metadata, no content.")
  record AdminUserResponse(
      UUID userId,
      String email,
      Role role,
      UserStatus status,
      boolean phoneVerified,
      boolean ageVerified,
      Instant lastLoginAt,
      Instant createdAt) {

    static AdminUserResponse of(User user) {
      return new AdminUserResponse(
          user.getId(),
          user.getEmail(),
          user.getRole(),
          user.getStatus(),
          user.getPhoneVerifiedAt() != null,
          user.getAgeVerifiedAt() != null,
          user.getLastLoginAt(),
          user.getCreatedAt());
    }
  }

  record UserPage(List<AdminUserResponse> content, long totalElements, int page, int size) {}

  private final AdminUserService users;

  AdminUserController(AdminUserService users) {
    this.users = users;
  }

  @GetMapping
  @Operation(summary = "Search accounts by role, status and email")
  UserPage search(
      @RequestParam(required = false) Role role,
      @RequestParam(required = false) UserStatus status,
      @RequestParam(required = false) @Size(max = 100) String email,
      @RequestParam(defaultValue = "0") @Min(0) int page,
      @RequestParam(defaultValue = "50") @Min(1) @Max(200) int size) {
    Page<User> found = users.search(role, status, email, PageRequest.of(page, size));
    return new UserPage(
        found.getContent().stream().map(AdminUserResponse::of).toList(),
        found.getTotalElements(),
        page,
        size);
  }

  @GetMapping("/{userId}")
  @Operation(summary = "One account")
  AdminUserResponse one(@PathVariable UUID userId) {
    return AdminUserResponse.of(users.require(userId));
  }

  @PostMapping("/{userId}/suspend")
  @Operation(
      summary = "Suspend an account",
      description = "Revokes every refresh token; the account cannot sign in until reactivated.")
  AdminUserResponse suspend(@PathVariable UUID userId) {
    return AdminUserResponse.of(users.suspend(userId));
  }

  @PostMapping("/{userId}/reactivate")
  @Operation(summary = "Reactivate a suspended account")
  AdminUserResponse reactivate(@PathVariable UUID userId) {
    return AdminUserResponse.of(users.reactivate(userId));
  }
}
