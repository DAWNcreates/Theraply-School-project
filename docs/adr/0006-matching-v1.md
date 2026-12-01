# ADR-0006: Matching v1 — factor set and weight redistribution

- **Status:** Accepted
- **Date:** 2026-09-21

## Context

Section 6.1 specifies a deterministic, explainable weighted-sum matcher whose weights live in
configuration and sum to 1. Two of the seven factors it names cannot be computed yet: availability
needs the scheduling module (Phase 4), and semantic similarity needs an `EmbeddingPort` adapter
(Phase 10). A third — the patient's free-text budget — has no home in the patient profile, which
section 5.2 does not give a budget field.

## Decisions

**1. An inapplicable factor is dropped from the run, not scored zero.** The score is the weighted
mean over the factors that actually applied: `Σ(wᵢ·sᵢ) / Σ(wᵢ)`. Scoring an unanswerable question as
zero would drag every therapist's total down by the same amount, which changes nothing about the
ranking but makes the number meaningless — a patient told "62% match" would be reading a figure
whose ceiling was 0.75. The per-factor breakdown returned to the client carries the *effective*
weight after redistribution, so the numbers a client renders add up to the score it was given.

This is how the semantic and availability factors are "disabled cleanly" as section 6.1 requires,
and it means Phases 4 and 10 switch them on by supplying a value, with no change here.

**2. Weights are validated at startup.** `MatchingProperties` refuses to construct unless every
factor has a weight, none is negative, and they sum to 1 (±1e-6). Negativity is checked before the
sum, because two negative weights can cancel into a total that looks correct. Weights that do not
sum to 1 still produce plausible-looking scores, so this has to fail loudly rather than be caught by
inspection.

**3. Communication-style matching is not implemented; cultural fit is.** Section 6.1 asks for
"communication-style/cultural fit, only if the patient opted in". The patient profile has a
`communicationStyle`, but section 5.3 gives the therapist profile no counterpart, so there is
nothing to compare it against. Rather than invent a therapist-side field or fake the factor, the
single `STYLE_AND_CULTURE` factor scores cultural fit only: word overlap between the patient's
special-category `culturalPreferences` and the therapist's `clientPopulations` and languages. It is
computed **only** when the patient opted in to storing special-category data (N5), and the method is
deliberately crude and documented as such. Adding a therapist-side communication style is
[OPEN_QUESTIONS #15](../OPEN_QUESTIONS.md).

**4. Budget is a per-run override, not a profile field.** Section 6.1 says price fit applies "if a
budget is given", and section 5.2's profile has nowhere to give one. `POST /matching/runs` therefore
accepts `budgetMinor` among its overrides; without it the price factor does not apply. Overrides are
merged into the snapshot *before* it is persisted with the run, so a stored run always shows exactly
what it scored against.

**5. The semantic factor is consent-gated in the application layer, not the engine.** Whether an
embedding adapter exists, and whether the patient granted `AI_PROCESSING` (N11), are decisions the
scoring arithmetic has no business making. `MatchingService` assembles the similarity values and the
engine receives an `OptionalDouble`. An adapter failure is caught and the factor dropped: a worse
recommendation beats no recommendation (N13).

## Consequences

- Two of seven weights currently do nothing. That is visible in `application.yml`, commented, and
  the default set is a starting point rather than a tuned one ([OPEN_QUESTIONS #16](../OPEN_QUESTIONS.md)).
- Ranking is a total order — score, then availability, then id — so runs are reproducible and there
  is no popularity, recency or revenue term. A property test asserts hard filters are never violated
  across 400 generated inputs, and a shuffle test asserts the order does not depend on input order.
- `MatchingEngine` has no Spring dependency, so the golden fixtures are plain arithmetic: the
  documented 0.75 example is checked by hand in `MatchingEngineTest`.
