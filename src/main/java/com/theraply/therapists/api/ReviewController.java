package com.theraply.therapists.api;

import com.theraply.shared.security.CurrentUser;
import com.theraply.therapists.application.ReviewService;
import com.theraply.therapists.domain.TherapistReview;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Therapist reviews (section 5.3).
 *
 * <p>Reading is open to any authenticated user — reviews are how a patient chooses a therapist.
 * Writing is restricted to patients who have actually completed a session with them, which is
 * checked against the scheduling module rather than taken on trust.
 */
@RestController
@RequestMapping("/api/v1/therapists")
@PreAuthorize("isAuthenticated()")
@Tag(name = "Therapist reviews")
class ReviewController {

  record SubmitReviewRequest(@Min(1) @Max(5) int rating, @Size(max = 4000) String comment) {

    /** A review comment is a patient's own words about their care (N7). */
    @Override
    public String toString() {
      return "SubmitReviewRequest[rating=" + rating + "]";
    }
  }

  @Schema(description = "A published review. The patient is identified only to its author.")
  record ReviewResponse(
      UUID reviewId, int rating, String comment, Instant createdAt, Instant updatedAt) {

    static ReviewResponse of(TherapistReview review) {
      return new ReviewResponse(
          review.getId(),
          review.getRating(),
          review.getComment(),
          review.getCreatedAt(),
          review.getUpdatedAt());
    }

    @Override
    public String toString() {
      return "ReviewResponse[reviewId=" + reviewId + ", rating=" + rating + "]";
    }
  }

  record ModerationRequest(@NotBlank @Size(max = 500) String reason) {}

  private final ReviewService reviews;

  ReviewController(ReviewService reviews) {
    this.reviews = reviews;
  }

  @GetMapping("/{therapistId}/reviews")
  @Operation(summary = "Published reviews of a therapist")
  List<ReviewResponse> forTherapist(@PathVariable UUID therapistId) {
    return reviews.publishedFor(therapistId).stream().map(ReviewResponse::of).toList();
  }

  @PostMapping("/{therapistId}/reviews")
  @PreAuthorize("hasRole('PATIENT')")
  @Operation(
      summary = "Review a therapist",
      description =
          "Requires at least one completed session with them. This is an upsert and always "
              + "answers 200: there is one review per patient per therapist, and submitting again "
              + "edits it rather than adding a second one.")
  ReviewResponse submit(
      @PathVariable UUID therapistId, @Valid @RequestBody SubmitReviewRequest request) {
    return ReviewResponse.of(
        reviews.submit(
            CurrentUser.require().id(), therapistId, request.rating(), request.comment()));
  }

  @GetMapping("/reviews/mine")
  @PreAuthorize("hasRole('PATIENT')")
  @Operation(summary = "Reviews I have written")
  List<ReviewResponse> mine() {
    return reviews.writtenBy(CurrentUser.require().id()).stream().map(ReviewResponse::of).toList();
  }

  @PostMapping("/reviews/{reviewId}/hide")
  @PreAuthorize("hasRole('ADMIN')")
  @Operation(
      summary = "Hide a review",
      description =
          "Moderation. The reason is internal and is never shown to the patient or the therapist; "
              + "a hidden review also leaves the therapist's aggregate rating.")
  ReviewResponse hide(@PathVariable UUID reviewId, @Valid @RequestBody ModerationRequest request) {
    return ReviewResponse.of(reviews.hide(reviewId, request.reason()));
  }

  @PostMapping("/reviews/{reviewId}/publish")
  @PreAuthorize("hasRole('ADMIN')")
  @Operation(summary = "Restore a hidden review")
  ReviewResponse publish(@PathVariable UUID reviewId) {
    return ReviewResponse.of(reviews.publish(reviewId));
  }
}
