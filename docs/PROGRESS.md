# Progress

Updated at the end of every slice. `CLAUDE.md` + this file must be enough to resume from a cleared session.

## Current state

**Phases 0–8 complete.** `./mvnw -Pci verify` green: 581 tests, coverage gate met, Spotless clean,
no compiler warnings. **Next: Phase 9 — safety and moderation (§5.15, §5.16, §6.4).**

Carried forward: the demo therapist seeder (`DemoDataSeeder`, section 7) — the seeding flag and
guard exist but no data is generated yet. Also not yet seeded: the CBT thought-record worksheet
template the brief names in §5.10 (the template model and API exist; the library is empty).

## Test campaign (2026-10-18) — branch `test/campaign`

Run per `docs/strategie-de-test/KICKOFF_PROMPT.md` + `TEST_STRATEGY.md`; everything lives under `tests/`
(start with `tests/README.md`, verdict in `tests/docs/reports/final-summary.md`).

- 157 cases / 97 requirements, single source `tests/kiwi/cases/*.yaml`, synced to Kiwi TCMS
  (https://localhost:8444, plan 1) by `sync_kiwi.py`; results pushed per build by `push_results.py`
  (Allure, Surefire, Playwright JUnit, GraphWalker, `results-extra.yaml`), anomalies as Kiwi bugs.
- Reference build `2026-10-19` (valid Ollama Cloud key, real model): 135 passed, 16 failed,
  0 blocked, 6 not run (human-only). 20 anomalies (ANO-01…20), 3 fixed. Real-AI-only findings:
  ANO-17 (RAG min-similarity 0.25 too low for bge-m3), ANO-18 (smart-journal opt-in read at
  processing time), ANO-20 (French risk phrase missed: lexicon gap + non-deterministic classifier).
- Tools: JUnit/REST Assured (tag `deployed`, `-Pcampaign`), Playwright (`tests/e2e`),
  GraphWalker on JDK 21 (`tests/mbt`), JMeter, ZAP, SonarQube, Jenkins (`Jenkinsfile`, profile `ci`
  of `tests/infra/docker-compose.test.yml`).
- App code changed during the campaign only for ANO-01/02/03 and the TDD demo clock
  (`DemoClock`, `/api/v1/demo/clock`, demo profile only). Failing tests stay failing; open anomalies
  are documented, not fixed.
- Open blockers for a beta: ANO-06 (AI safety decisions not stored), ANO-11 (pool deadlock under
  ~10 concurrent logins/bookings), plus the patient journey (ANO-10, ANO-07).

## Real AI providers and pre-campaign fixes (2026-10-18)

- **The demo stack's AI is real, never mocked** (owner's decision). New `OllamaLlmAdapter`
  (`theraply.integrations.llm=ollama`, Ollama's `/api/chat`, JSON mode for JSON prompts, `think`
  level configurable): the demo uses Ollama Cloud `gpt-oss:120b`. Embeddings go through the existing
  HTTP adapter to the host's Ollama (`bge-m3`, 1024 dimensions, en+fr) — the owner's choice for open
  question #23. Keys from `.env` (template: `.env.example`); without the Ollama key the API refuses to
  start. The JUnit suite (`test` profile) still uses the fakes. Token caps in the demo profile are
  raised (RAG 4000, insight 2000, classifier 1500): gpt-oss reasons first and that counts toward the
  cap. The base RAG cap also went 700 → 4000 for the Claude configuration (Sonnet 5 thinks too).
- **ANO-01 fixed:** the JWT decoder now rejects a token whose account is DELETED, read on every
  request. Suspension is unchanged (documented 15-minute window plus the messaging re-check).
- **ANO-02 fixed:** `/ai/ask` without `language` uses the patient's account language, so the safety
  check runs with the right lexicon.
- The `tests/` acceptance folder (Node specs, manual test book, anomaly sheets) was removed at the
  owner's request; the campaign is being redone in a test-management tool. A zip backup is on the
  owner's desktop.

## Frontend (Angular, `frontend/`) — owner request, outside the brief

The brief rules a frontend out of scope; the owner asked for one. Every route now has a real page:
patient, therapist and admin areas are complete against the existing API, with no backend
changes beyond the bug fix below.

- **Therapist:** caseload, patient workspace (tabs appear per granted scope and say "not shared"
  rather than erroring; journal is per shared entry only), schedule (requests, outcomes,
  reschedule from real slots, calendar feed), sessions (join ticket, end, wrap-up with summary
  and private note side by side, labelled), private notes (own area, revisions), worksheets
  (shared assign/review dialogs), availability (weekly pattern, exceptions, booking rules),
  profile (four saves matching four resources; credential changes warn that they reopen
  verification), reviews (report to moderation).
- **Admin:** overview queues, verification, safety queue, moderation (content behind a stated
  reason), users, library authoring, crisis resources, AI index, analytics (withheld counts are
  gaps, never zeros; retention heatmap).
- `ui/line-chart.ts`: single-series trend line, drawn at real pixel width, hover tooltip and a
  hidden table for screen readers.

**Bugs found and fixed:**
- `GET /admin/users` returned 500 whenever no email filter was given — the null `String` reached
  Postgres as `bytea` (the `likePattern` convention in CLAUDE.md). Now a never-null escaped
  pattern; `AdminUserSearchTest` covers it. No test had called the list endpoint before.
- Icons rendered nothing anywhere: each shape sat in `<g [innerHTML]="null">`, which Angular applies
  after creating the child and so erased it.
- Live messaging never connected from a browser: `/ws` fell under `anyRequest().authenticated()`,
  and a browser cannot send a bearer token on a WebSocket handshake. The handshake is now
  permitted; the token is checked on STOMP CONNECT as designed. `WebSocketHandshakeTest` does a
  real handshake — the interceptor-level tests could not see this.
- The patient journal called the therapist-only `/journal/patients/{id}/shared` to learn which
  entries were shared (403). New patient endpoint `GET /api/v1/journal/shares` (identifiers only,
  keyed on the owner in the query), with a matrix row and a flow test.

**Gaps (API, not UI):** there is no endpoint to list draft library items, so the admin page keeps
draft ids in `localStorage` until they are published and says so; there is no therapist-facing
read of a patient's intake answers — the workspace only reports whether INTAKE is shared.

## Phase 11 — Analytics, privacy tooling, hardening (done)

Built (§5.16 analytics, N9, N12):

- **Analytics.** `daily_platform_metrics` and `weekly_retention_cohort`, filled by a nightly job
  that recomputes the last two days (events arrive late). Every number leaving the API passes the
  suppression rule: a non-zero count below k (default 5) is returned as `null` with
  `suppressed: true` — withheld, not rounded — and a small retention cohort is withheld whole so its
  size cannot be inferred from a later week. The metrics table has no text, uuid or json column at
  all, which is the structural version of "aggregate-only".
- **Export and erasure (N12).** `PersonalDataContributor` in the shared kernel; each module answers
  for its own tables. Export returns the person's writing, conversations and a log of who accessed
  their data, plus a plain statement of what is *not* included and why. Erasure deletes writing,
  vectors, insights and uploaded files, redacts the person's own messages, anonymises the account
  (reserved `.invalid` address, DELETED status) and keeps the audit log, invoices and the
  therapist's own records — saying so in the response. `clinical` deliberately has no contributor.
- **Demo mode (§7).** `DemoDataSeeder` in the application root package (composition, not a module):
  15 therapists across verification states, 40 patients at four stages, 60 days of check-ins,
  journals, goals, care relationships, conversations and a 30-item bilingual library — deterministic,
  idempotent, and obviously synthetic. Demo-only endpoints: seed, reset and the fake senders' outbox,
  permitted in the security chain only while demo seeding is on.
- **Hardening.** Payment webhooks now verify the gateway's signature over the raw bytes (the body is
  read as a string for exactly that reason) and an unverified callback gets the same 404 as an
  unknown provider. Dependabot and a dependency-scan CI job are configured. `docs/RUNBOOK.md`,
  `docs/DEMO.md` and `docs/SECURITY_REVIEW.md` written, the last of which is mostly a list of what
  has **not** been done.

**Bugs found and fixed:** a `@Bean` method sharing its name with its `@Configuration` class (only the
prod startup test caught it); a new repository method inserted between `@Query` and its method,
which silently orphaned the annotation; `JdbcClient` cannot bind `java.time` values.

New open questions: #23 (which embeddings provider, and the data-processing review it needs).

## Phase 10 — AI services (done)

Built (§6.0–6.3):

- **Ports and adapters.** `LlmPort` (template id + version, purpose, model, token cap, timeout),
  `EmbeddingPort`, `VectorIndexPort` (the patient id is a parameter of every method — there is no
  "search everything" overload to reach for). Deterministic fakes for both models, so the demo and
  the whole suite run offline; real adapters are an Anthropic Messages-API client and a generic
  HTTP embeddings client, both selected by `theraply.integrations.*` with keys from the environment.
  `Unconfigured*` beans fail every call, so an unconfigured deployment refuses rather than improvises.
- **Personal RAG.** `V15__ai.sql` `ai_chunk` (pgvector, excerpt text encrypted, `embedding_model`
  and `dimension` per row); indexing through domain events, idempotent, consent-gated; retrieval
  filters by patient **and** model in the SQL; the flow is consent → budget → safety(input) →
  retrieve → model → safety(output), and neither question nor answer is stored.
- **Smart Journal.** Opt-in per patient (`ai_patient_setting`), strict JSON from the model filtered
  against a controlled vocabulary, one retry then `FAILED`; the weekly dashboard and recurring-theme
  counts are plain SQL over the stored codes, never a second model call.
- **Semantic factor in matching** (already wired in Phase 3) now has an adapter; **semantic content
  recommendations** compare the patient's recent excerpts with the library's public text.
- **Operations.** Per-purpose daily budgets (`ai_usage`, counted in its own transaction so a failed
  call still costs its quota), a `ai` rate-limit bucket per user, a timeout/retry/circuit-breaker
  wrapper, an index-status and reindex API for administrators, audited.

Guard-rail tests: `AiIsolationTest` (one patient never retrieves another's excerpts, including a
forged id; private notes are not indexable — the source-type allowlist has no member for them;
deletion and consent withdrawal purge; stored excerpts are ciphertext; another model's vectors are
ignored), `PersonalRagTest` (citations, "nothing relevant" is an answer, prompt-injection structure,
blocked on risk, fail-closed, budget, nothing persisted), `SmartJournalTest` (opt-in, vocabulary,
retry-then-FAILED, encryption, dashboard, therapist has no route), `AiOperationsTest`.

**Deliberately not claimed:** the fake embedding adapter is lexical, so it cannot demonstrate
cross-language retrieval. The brief's multilingual fixture exists as a test that runs **only** when a
real adapter is configured, and skips otherwise — the property belongs to the chosen model, and
nothing here has measured one. See ADR-0002's amendment.

Decisions: ADR-0002 amended (HTTP adapter rather than the SDK; provider-neutral embeddings
configuration; `vector` column without a fixed dimension). New open questions: #22 (AI wording and
labelling need clinical sign-off).

## Phase 9 — Safety and moderation (done)

Built (§5.15, §5.16, §6.4):

- **Safety pipeline.** A deterministic rule layer (versioned lexicon in resources) plus a classifier
  behind `RiskClassifier`; the final level is the higher of the two. Assessments record levels and
  category codes — **never the text** (N7). Escalation per level is configuration: resources,
  therapist notification, incident, AI block, urgency.
- **Fail closed, and never in the way of people.** A classifier failure blocks AI paths and opens a
  `SAFETY_DEGRADED` incident; messages and journal entries are assessed *after* they are saved and
  are never blocked (N13).
- **Incidents** with an explicit OPEN → ACKNOWLEDGED → IN_REVIEW → RESOLVED table and an admin queue
  that shows identifiers and levels only.
- **Crisis resources**: seeded rows are PLACEHOLDER and say so in their own text; a placeholder can
  never be marked verified; production refuses to start if it is configured to serve unverified rows
  (`SafetyProductionCheck`), and the public endpoint is reachable without signing in.
- **Moderation.** Reports (a message can only be reported by someone in the conversation), cases with
  an encrypted content snapshot frozen at report time, and a single audited route to that snapshot
  that requires a written reason. Outcomes: dismiss, warn, hide (content and reviews only) or
  suspend — suspension revokes refresh tokens and blocks sending immediately.

**Bug found and fixed (worth remembering):** approving a therapist's verification never activated
their account — `User.activate()` had no caller — so every verified therapist stayed `PENDING`. It
went unnoticed because nothing checked the status until messaging did. Approval now activates, and
`VerificationAndDiscoveryTest` pins it.

Two more fixes from the same pass: the library search failed in SQL whenever no search text was given
(a null parameter reaches Postgres untyped, so `lower()` had nothing to work on), and the admin
verification queue had no per-therapist filter, which made the test fixtures poll a growing page and
eventually miss their own case.

New open question: #21 (a journal-triggered escalation reaches the review queue but does not tell the
therapist).

## Phase 8 — Content and billing (done)

The brief says the business model is undecided, so this is a **mechanism, not a policy**: a plan is
a named set of `Feature`s at a price, and entitlement is the union of the configured baseline, the
user's live subscriptions and any organisation plan they belong to. Pay-per-session, student plans,
premium tiers and organisation plans are all rows, not code.

Built:

- Migration `V13__content_and_billing.sql`: content items (+ topics, progress), plans (+ features),
  organisations and members, subscriptions (one live per subject per plan), payments, invoices, and
  a webhook event log.
- `EntitlementService` is the only billing concept other modules see. Messaging and booking now
  call `require(...)`. The baseline grants MESSAGING, SESSIONS and SELF_CARE; if the lookup itself
  throws it **fails open for human contact** — a billing fault must not cut someone off from their
  therapist (N13). PAST_DUE and a cancelled-but-paid-up subscription still entitle.
- Payment idempotency on two keys: the caller's `Idempotency-Key` (client retries) and the
  gateway's `provider_ref` (provider redeliveries), both unique columns. No card data enters the
  system; `PaymentPort` exchanges an amount for a reference.
- Webhooks are logged under a unique `(provider, event_id)` before being applied, so a redelivery
  is accepted and ignored. Only the configured gateway's provider is believed; with no gateway
  configured, every callback is refused. Signature verification is `TODO(phase-11)`.
- Content: published-only search by topic/type/language/text, premium items listed but with body
  and URL withheld until entitled, forward-only progress, and rule-based recommendations from the
  patient's concerns and goals (Phase 10 adds semantic ones; this stays as the fallback).

**Things to remember:** I forgot the `Unconfigured*` bean for `PaymentPort` — the exact rule in
`CLAUDE.md` — and prod startup failed. I had also written a javadoc claiming the webhook endpoint
was "only mounted while a fake gateway is configured", which was false; it is now true in effect,
because callbacks are refused unless they name the configured gateway's provider.

## Phase 7 — Wellbeing and therapist workspace (done)

Built:

- Migration `V12__wellbeing.sql`: journal (+ tags, per-entry shares), check-ins, goals →
  activities → logs → reviews, and the worksheet library, assignments, submissions and reviews.
- `SharingPolicy` is the single gate every therapist read passes through — one check and one audit
  call rather than four near-identical ones across the sub-areas. A missing scope is 404, so a
  therapist cannot learn that a patient records their mood.
- Journal is private by default with no "shared" flag: visibility lives entirely in share rows, so
  a new entry is private because nothing grants access yet. Revoking deletes the row. Withdrawing
  the JOURNAL_SHARING consent revokes every share while leaving the entries (N3, N4).
- Progress series are bucketed in SQL, in the patient's own zone — bucketing in Java would put a
  late-evening check-in on the wrong day. The metric is allowlisted, never interpolated from input.
- Goals, habits and progress are one model: a habit is an activity that recurs, progress is logs
  counted over a window. Logs are one-per-day, so ticking twice is the same tick.
- Worksheets: versioned per-language templates with JSON field definitions, assign → start →
  submit → review, answers encrypted as one blob.
- Workspace dashboard and per-patient view, with each section gated on its own scope so a revoked
  scope removes the section rather than erroring. Attention flags are rule-based, configurable, and
  each carries its reason code; rules that read wellbeing data run only when the scope is held.

**Things to remember:** Spring Data does **not** discover repository interfaces nested inside a
class — they must be top-level files. Grouping eleven of them into one file compiled fine and then
failed at context startup with `NoSuchBeanDefinitionException`. Attention thresholds are
placeholders pending clinical review (OPEN_QUESTIONS #13); medication tracking is deliberately
absent rather than present-but-disabled (#8).

## Phase 6 — Live sessions, private notes, reviews (done)

Built:

- Migration `V11__sessions_clinical_reviews.sql`: `therapy_session`, `session_event`,
  `session_summary`, `session_wrap_up`, `private_note`, `private_note_revision`,
  `therapist_review`.
- Sessions are created from appointment events, so one cannot exist without a booking. Join window
  opens before the start and stays open past the end; `VideoPort` (fake adapter) issues a room
  reference and a short-lived token scoped to one participant. **No recording, no transcription** —
  the absence of those methods on the port is the design.
- `NoShowJob` distinguishes MISSED (nobody came) from TECH_FAILURE (someone came, never closed), so
  a patient who attended is never recorded as a no-show.
- Wrap-up checklist: summary, private note, goals, worksheet, next appointment. No step is
  mandatory. The private-note step ticks from an event carrying identifiers only — the wrap-up
  never reads a note.
- Private notes (N2): encrypted, revision-appending, author-scoped at the query level, audited on
  every read including refused ones.
- Reviews: gated on a completed appointment, one per patient per therapist (upsert, 200), and
  moderatable; hiding also removes the rating from the therapist's aggregate.

**Things to remember:** reviews introduced a module cycle — `care -> therapists -> scheduling ->
care`. Fixed by inverting: `therapists` declares `ReviewEligibility` and `scheduling` implements
it, since scheduling already depended on therapists. When a new cross-module call closes a cycle,
invert the arrow with a port rather than adding another method to the other module's `*Api`.

## Phase 5 — Messaging and notifications (done)

**ADR-0003 decided by the owner: option A, plaintext message bodies with Postgres full-text
search.** This does not breach N5 (which lists journals, notes, worksheet answers, summaries and
special-category preferences, deliberately not message bodies), but it does mean message text is
readable in the database, in backups and in the search index. The ADR judged that acceptable only
alongside disk-level encryption at rest and a legal opinion for health data — neither exists yet,
tracked as OPEN_QUESTIONS #19, `TODO(legal-review)`.

Built:

- Migration `V10__messaging.sql`: `conversation`, `message`, `attachment`, `notification`,
  `notification_delivery`. An immutable `theraply_unaccent` wrapper makes accent folding usable in
  a generated `tsvector` column; search combines that with a `pg_trgm` index for substrings.
- One conversation per care relationship, created and closed by care events. Closing stops new
  messages; what a therapist may still *read* stays `CareAccessPolicy`'s decision.
- Idempotent send on a client-generated message id; identical content returns the original,
  different content under a taken id is 409. Cursor paging on `(sentAt, id)` so pages cannot skip
  or repeat. Read receipts in one UPDATE.
- Attachments and voice messages through `FileStoragePort` and `ScanPort` (local disk + EICAR-aware
  fake). Scan happens before storage; an unscanned or infected file is never served. Allowlisted
  MIME types, served as `application/octet-stream` with `nosniff`.
- STOMP over WebSocket: JWT on CONNECT, participant check on every SUBSCRIBE, and no publish path
  at all — sending goes through REST so it is audited, rate-limited and safety-assessed once.
  Realtime frames carry identifiers only.
- Notification centre with per-type default channels, preference filtering, outbox fakes for
  EMAIL/SMS/PUSH, and `SessionReminderJob` made idempotent by a unique `dedupe_key`.

**Things to remember:** `Instant.now()` in a controller fails `ClockDisciplineTest` — inject
`Clock`. `CorsProperties` moved to `shared.security`: the WebSocket endpoint needs the same
allowlist, and browsers do not apply CORS to WebSocket handshakes, so that origin check is the only
defence there. Every new fake adapter needs a matching `theraply.integrations.*` entry in
`application-prod.yml` plus an `Unconfigured*` bean, or `ProductionSafetyGuard` refuses to start
prod.

## Phase 4 — Scheduling (done)

Built:

- Migration `V9__scheduling.sql`: `availability_rule` (+ formats), `availability_exception`,
  `therapist_booking_policy`, `appointment_series`, `appointment`, `calendar_feed_token`. Double
  booking is prevented by two Postgres exclusion constraints (`btree_gist` + `tstzrange`), one for
  the therapist and one for the patient, scoped to the statuses that occupy a calendar.
- `SlotCalculator`: pure, no Spring. Rules are weekly and local, resolved per date in the
  therapist's zone. The hour lost to a spring-forward is skipped rather than shifted; the repeated
  hour of a fall-back is offered once.
- Booking with minimum-notice, cancellation-window and reschedule limits — per therapist, falling
  back to platform defaults — plus auto-confirm or manual accept.
- Rescheduling supersedes the original (status RESCHEDULED) and books a replacement; recurring
  series book every free occurrence and report the clashes rather than failing.
- ICS export per appointment and a revocable subscription feed behind a hashed random token.
- `SeriesExtensionJob` (nightly) tops series up to the rolling horizon.
- `SchedulingApi` for later phases, including `hasCompletedAppointment` (reviews depend on it).

**Things to remember:** Phase 2 had taken `PUT /therapists/me/availability` for "accepting new
patients"; §5.6 assigns that path to scheduling, so the profile endpoint moved to
`PUT /therapists/me/accepting-patients`. Rescheduling has to flush the RESCHEDULED status before
inserting the replacement, or the appointment collides with itself in the exclusion constraint —
the same flush-ordering trap as Phase 3's therapist switch. A slot that is not in the therapist's
pattern (422) is deliberately distinguished from one that has since been taken (409 with
alternatives); collapsing them tells a patient the therapist does not work then, which is false.

## Phase 3 — Matching, care relationships, therapist switching (done)

Built:

- Migration `V8__care_and_matching.sql`: `care_relationship` (partial unique index enforcing one
  ACTIVE therapist per patient), `care_sharing_scope`, `match_run`, `match_result`,
  `therapist_change_request` (one open request per patient).
- `care` module. `CareAccessPolicy.canAccess(therapistId, patientId, scope)` is the single place
  that answers whether a therapist may see a patient's data; it fails closed and also checks the
  `THERAPIST_DATA_ACCESS` consent, so withdrawal denies immediately (N4). Scopes are stored with
  their answer, not by presence, so "refused" is distinguishable from "never asked". Ending revokes
  in the committing transaction — never in a listener.
- `matching` module. Engine v1 is pure Java (no Spring): hard filters, weighted-sum scoring,
  per-factor breakdown, translated "why this match" reasons and a disclaimer. Runs are stored with
  the snapshot and weights they used, so an old recommendation stays reproducible.
- Change-request flow: private encrypted reason, fresh recommendations, and a `select` that ends the
  old relationship and starts the new one in one transaction.
- Endpoints: `POST|GET /api/v1/matching/runs{,/{id}}`, `GET|POST /api/v1/matching/change-requests`,
  `POST .../change-requests/{id}/select`, `DELETE .../change-requests/{id}`,
  `POST /api/v1/care/relationships`, `GET /api/v1/care/relationships/me`,
  `PUT|POST /api/v1/care/relationships/{id}/{scopes,end}`.
- `EmbeddingPort` declared in `ai` (no adapter yet) so Phase 10 only has to supply an implementation.
- `TherapistSummary` gained `maxActivePatients` for the capacity hard filter.

**Things to remember:** Hibernate orders inserts before updates inside one flush, so
`switchTherapist` must `flush()` after ending the old relationship — otherwise the new ACTIVE row
hits the one-active-per-patient index while the old one is still ACTIVE and a legitimate switch
fails as a conflict. Tests in `CareAndMatchingFlowTest` share one database, so asserting "my
therapist ranks first" is not deterministic; give a therapist a language nobody else speaks and ask
for it as a MUST.

Decisions: ADR-0006 (factor set, weight redistribution, why communication-style matching is not
implemented). Open questions 15–18 added.

## Phase 2 — Onboarding, therapist profiles, verification (done)

Built:

- Migrations `V6__patient_profiles.sql`, `V7__therapist_profiles.sql`.
- Controlled vocabularies in `shared.vocabulary` (shared by both sides of matching), served with
  translated labels by `GET /api/v1/reference/{vocabulary}`.
- Resumable patient onboarding: steps saved independently and revisitable, `remainingSteps` reported,
  completion takes an immutable `PatientProfileSnapshot` (JSONB) so matching runs stay reproducible.
  Special-category answers are encrypted, opt-in, and cleared on opt-out.
- Therapist profiles: presentation, credentials, session types (`Money`, minor units), availability.
  Changing licence or credentials sends a VERIFIED profile back to PENDING and publishes
  `CredentialsChanged`.
- `VerificationCase` state machine with an explicit transition table; admin API to review, approve,
  reject and suspend. Approving an expired licence is refused.
- Discovery: only VERIFIED + accepting + current licence, with filters (concern, approach, language,
  format, gender, price, text), sorting and paging. Unknown or hidden therapist is 404, not 403.
- `LicenceExpiryJob` (nightly): expires run-out licences and warns at 30/7 days.
- Module APIs: `PatientsApi`, `TherapistsApi`.

**Things to remember:** Modulith's `@ApplicationModuleListener` is asynchronous (after commit), so
tests that depend on a cross-module event must poll rather than assume. The verification case is
opened at registration, before licence details exist, so `openCase` refreshes the open case's licence
date instead of creating a second one.

## Phase 1 — Identity, consent, preferences (done)

Built:

- Migrations `V4__identity.sql` (users, external_identity, refresh_token, otp_challenge, consent,
  notification_preference) and `V5__dev_outbox.sql`.
- Registration with mandatory terms + privacy consent and the age policy (N10); patients become
  ACTIVE, therapists stay PENDING for Phase 2 verification. ADMIN cannot self-register.
- Sign-in with password or Google/Apple ID token (fake verifier); account linking only on a
  provider-verified address. Lockout with exponential backoff.
- Access tokens (RS256, `kid`) + refresh rotation with family reuse detection.
- Consents: grant, withdraw, re-grant, history; `ConsentGranted`/`ConsentWithdrawn` events; audited.
- Phone verification by OTP: hashed codes, expiry, attempt limit, resend cooldown.
- `/me` profile and notification preferences (IN_APP cannot be disabled — safety escalations use it).
- Bucket4j rate limiting via `@RateLimited`; Argon2id passwords (BouncyCastle); admin bootstrap.
- `IdentityApi` for other modules: account lookup, `hasActiveConsent`, `isActive`.

Endpoints: `POST /api/v1/auth/{register,login,refresh,logout}`, `POST /api/v1/auth/oauth/{provider}`,
`GET|PATCH /api/v1/me`, `GET|POST /api/v1/me/consents`, `DELETE /api/v1/me/consents/{type}`,
`GET|PUT /api/v1/me/preferences`, `POST /api/v1/me/phone/otp/{request,verify}`.

**Bug found and fixed (worth remembering):** failed-login counters, burned OTP attempts and the
refresh-family revocation were all written in the transaction that then threw, so every one of them
was rolled back — lockout, attempt limits and theft response silently did nothing. They now commit
through `SecurityCounters` (`REQUIRES_NEW`). Any future "record then throw" path needs the same.

Decisions: fake adapters are selected by explicit property (`theraply.integrations.*`), not
`@ConditionalOnMissingBean` on `@Component` (which does not work); ports with no adapter get an
`Unconfigured*` bean that fails at call time with 503 rather than at startup.

## Phase 0 — Foundation (done)

Built:

- Maven project (Boot 4.1.1, Java 25), wrapper, Spotless, JaCoCo (80% gate on `domain`/`application`),
  CI workflow, `-Pci` profile with warnings-as-errors.
- 19 module skeletons with `@ApplicationModule`; `ModularityTests` verifies boundaries and the module list.
- Migrations: `V1` extensions (vector, btree_gist, pg_trgm), `V2` `audit_event` + append-only triggers,
  `V3` Modulith event publication tables.
- Profiles demo/dev/test/prod; `ProductionSafetyGuard` (`NonProductionComponent` + `ProductionCheck`),
  proven by booting the real app under `prod` both ways.
- Shared kernel: Problem Details error model (RFC 9457, stable codes, i18n en/fr), injected `Clock`,
  AES-256-GCM `FieldEncryptor` + `EncryptedStringConverter` + `KeyProvider` (dev/env), `@Sensitive` +
  `Redacted`, correlation-id filter with ECS JSON logs, i18n plumbing, OpenAPI config.
- Security baseline: stateless resource server, RS256 with `kid`, issuer validation, method security,
  strict CORS allowlist, security headers, Problem Details for 401/403, `@PublicEndpoint`.
- Audit skeleton: `AuditService`, `@Audited` AOP aspect, HMAC'd IP, `REQUIRES_NEW` transaction.
- Testcontainers base (pgvector image), Docker/compose, README.

Guard-rail tests that fail the build on regressions: `EndpointRuleCoverageTest` (N1),
`SensitiveToStringGuardTest` (N7), `ClockDisciplineTest`, `MessagesCompletenessTest`.

Decisions: see `docs/adr/`. ADR-0003 (message encryption) is **provisional — option D**, needs owner
confirmation before Phase 5.

Deviations from the brief:

- No git repository (owner declined), so no commits. CI workflow exists but nothing runs it.
- Arabic dropped; en + fr only (owner decision).
- Bucket4j and Resilience4j deferred to the phases that need them (ADR-0001, `BACKLOG.md`).
- `docker compose` publishes the DB on `${DB_PORT:-5432}`; 5432 is taken by another project locally.
