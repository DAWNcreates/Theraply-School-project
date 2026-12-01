package com.theraply.ai.api;

import com.theraply.ai.EmbeddingPort;
import com.theraply.ai.application.ReindexService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Operating the index (section 6.0).
 *
 * <p>Nothing here reads anyone's content: the operator sees model names and counts. Re-indexing is
 * audited because it touches every patient's private index.
 */
@RestController
@RequestMapping("/api/v1/admin/ai")
@PreAuthorize("hasRole('ADMIN')")
@Validated
@Tag(name = "AI administration")
class AdminAiController {

  record IndexStatusResponse(String embeddingModel, int dimension, long staleChunks) {}

  private final ReindexService reindex;
  private final EmbeddingPort embeddings;

  AdminAiController(ReindexService reindex, EmbeddingPort embeddings) {
    this.reindex = reindex;
    this.embeddings = embeddings;
  }

  @GetMapping("/index")
  @Operation(
      summary = "Index status",
      description =
          "How many stored excerpts were embedded by a model other than the current one. Those "
              + "are never returned by retrieval until they are re-indexed.")
  IndexStatusResponse status() {
    return new IndexStatusResponse(
        embeddings.modelId(), embeddings.dimension(), reindex.staleCount());
  }

  @PostMapping("/index/reindex")
  @Operation(
      summary = "Re-index patients whose vectors are stale",
      description = "Run in batches; returns what is left.")
  ReindexService.Report reindexStale(
      @RequestParam(defaultValue = "50") @Min(1) @Max(500) int limit) {
    return reindex.reindexStale(limit);
  }

  @PostMapping("/index/patients/{patientId}/reindex")
  @Operation(summary = "Re-index one patient")
  ReindexService.Report reindexPatient(@PathVariable UUID patientId) {
    return reindex.reindexPatient(patientId);
  }
}
