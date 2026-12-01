# ADR-0002: AI stack (LLM client and embeddings)

- **Status:** Proposed (implementation is Phase 10; revisit before it starts)
- **Date:** 2026-09-21

## Context

All AI sits behind ports (`LlmPort`, `EmbeddingPort`, `VectorIndexPort`) with deterministic fakes for
tests and the demo. Two choices remain: how to call Claude, and which embeddings model to use.
Facts checked on 2026-09-21:

- Anthropic's Java SDK `com.anthropic:anthropic-java` is at 2.64.0 on Maven Central.
- Spring AI 2.0.1 (GA, for Boot 4) offers `spring-ai-starter-model-anthropic`, which "uses the
  official Anthropic Java SDK under the hood" and adds structured output (`outputSchema`), prompt
  caching strategies, timeout (default 60s) and retries (default 2).
- Anthropic "does not offer its own embedding model" and points to Voyage AI. Voyage's `voyage-4`,
  `voyage-4-large` and `voyage-4-lite` are documented as multilingual with 1024 default dimensions
  (also 256, 512, 2048, Matryoshka); `voyage-4-nano` is open-weight (Apache 2.0). Voyage's docs do
  **not** enumerate supported languages, so French retrieval quality must be measured, not assumed.
- Model ids are configuration per use case (RAG, journal analysis, safety classifier) and are looked
  up in Anthropic's docs at that time, never hard-coded in this ADR.

## Decision (proposed)

1. **LLM client: the official Anthropic Java SDK, called directly from an `ai.infra` adapter behind
   `LlmPort`.** We already own the port, retries, circuit breaker and prompt files, so Spring AI's
   `ChatModel` abstraction would add a second abstraction over the same SDK plus a new major
   framework dependency. The SDK gives direct access to structured output and prompt caching.
   Reversible: swapping to Spring AI later touches one adapter.
2. **Embeddings: `EmbeddingPort` with a canonical dimension of 1024.**
   - Real adapter: Voyage `voyage-4` over its HTTP API (the provider Anthropic documents), key from
     the environment.
   - Privacy-preserving alternative: a locally hosted open-weight model (`voyage-4-nano` or another
     multilingual model) so patient text never leaves our infrastructure. Sending journal text to a
     third-party embeddings processor needs a data-processing and cross-border review:
     `TODO(legal-review)`.
   - Demo and tests: `FakeEmbedding` (hash-based, 1024 dimensions), fully offline.
3. **pgvector columns are `vector(1024)`.** Every row stores `embedding_model` and `dimension`;
   changing model means a re-embedding job (reindex command), not silent mixing.
4. **Acceptance gate:** a small English/French retrieval fixture must pass with the chosen real model
   before it is enabled. Arabic is out of scope (Phase 0 decision), so no Arabic fixture.

## Consequences

- Phase 10 needs a benchmark run against the fixture; if `voyage-4` misses the bar, the local model is
  the fallback and this ADR is amended.
- Spring AI stays out of the dependency tree for now, which keeps Boot 4 upgrades simpler.

## Alternatives considered

- Spring AI Anthropic starter: viable and equivalent underneath; rejected only to avoid a redundant
  abstraction. Acceptable if we later want Spring AI's tool-calling or vector-store helpers.
- OpenAI or Cohere embeddings: no advantage over Voyage for this use case and add another vendor.

## Amendment (Phase 10, implemented)

What was built differs from the proposal in three places, each for a stated reason:

1. **The Anthropic adapter is a `RestClient` call, not the official SDK.** The port already owns the
   retry, the circuit breaker, the timeout and the prompt files, so the SDK would have contributed a
   dependency and a second object model for one POST. Swapping to the SDK later touches one class.
   The request and response shapes carry a `TODO(review)`: they follow the documented Messages API,
   and nobody has run them against the real endpoint from this codebase.
2. **The embeddings adapter is provider-neutral.** It posts `{model, input[]}` to a configured URL
   and reads `data[].embedding` — the shape Voyage and most others expose — so Voyage, a local
   model or anything else is a configuration change rather than a code change. The decision this
   ADR deferred (which model, hosted or local) is still open; see OPEN_QUESTIONS #23.
3. **The column is `vector`, not `vector(1024)`, and the fake produces 256 dimensions.** Every row
   stores its model and dimension, and retrieval filters on the model, so vectors from two models
   are never compared. Fixing the column at 1024 would have made the choice of model a migration;
   leaving it open costs an index (an ivfflat/hnsw index needs a fixed dimension) that the data
   volumes do not yet need. The index comes with the model decision.

**The acceptance gate has not been met.** The English/French retrieval fixture exists as a test that
skips unless a real adapter is configured, because the offline fake is lexical and cannot exhibit
cross-language retrieval. No model has been measured. Nothing in this repository should be read as
evidence that retrieval works in French.

