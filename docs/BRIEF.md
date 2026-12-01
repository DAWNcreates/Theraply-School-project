# THERAPLY — Backend Build Brief (for Claude Code)

**Audience:** Claude Code, acting as a senior Java/Spring Boot engineer and tech lead.
**Status:** kickoff brief. This file is the source of truth for *engineering decisions*. If `docs/spec.md` (the functional specification) exists, it is the source of truth for *functional detail*. If the two conflict, stop and ask.

**Contents:** 0 How to work · 1 Product context · 2 Decisions and stack · 3 Architecture rules · 4 Non-negotiables · 5 Module specifications · 6 AI and safety implementation · 7 Demo mode · 8 Phased plan · 9 Definition of done · 10 Reporting · 11 First task · Appendices A–B

---

## 0. How to work (read first)

1. **Plan before code.** For every phase (§8), first post a short plan: modules touched, tables, endpoints, tests, risks. Wait for my "go" before large changes. If I say "run autonomously", proceed phase by phase without waiting, but still stop on failing tests you cannot fix, on ambiguity as defined in item 5, and before any change that touches §4.
2. **Vertical slices.** Inside a phase: migration → domain → service → controller → tests → docs. Keep commits small and green, using Conventional Commits (`feat(scheduling): ...`).
3. **Prove it.** Never claim something works unless you ran it. Run `./mvnw verify` (or the narrowest relevant test goal while iterating) and report results honestly, including failures you did not fix.
4. **Don't guess APIs or versions.** Check current documentation for Spring Boot, Spring Security, Spring Modulith, Spring AI, Hibernate, pgvector, Flyway and Testcontainers before using them, and pin versions deliberately.
5. **Ask when it matters.** Ask (max 5 questions, each with your recommendation) only when an ambiguity would change the data model, authorization, or privacy behavior. Otherwise choose the sensible default, record it in an ADR (`docs/adr/`) and continue.
6. **No scope creep.** Ideas outside the current phase go to `docs/BACKLOG.md`. No frontend. No infrastructure this brief does not call for (no Kafka, Redis, Kubernetes, microservices).
7. **Persistent context.** In Phase 0 create a concise `CLAUDE.md` (≤ 100 lines): build/test commands, module map, architecture rules, the non-negotiables of §4, and pointers to `docs/BRIEF.md`, `docs/PROGRESS.md`, `docs/adr/`. Do not `@`-import this brief into it (it is large and would bloat every session); reference it by path and read the relevant section on demand. Update `CLAUDE.md` when a convention changes or when you catch yourself repeating a mistake. Clearing the conversation between phases is fine: `CLAUDE.md` + `docs/PROGRESS.md` must be enough to resume.
8. **Track progress** in `docs/PROGRESS.md` (phase, done / not done, decisions, open questions), updated at the end of every slice.
9. **Health-domain honesty.** This is a mental-health product. Never invent clinical guidance, legal requirements, regulatory claims, or hotline numbers. Where professional input is needed, leave `TODO(clinical-review)` or `TODO(legal-review)` and list it in `docs/OPEN_QUESTIONS.md`.

---

## 1. Product context

Theraply is a digital mental-health platform that connects patients with verified therapists and provides online therapy (video, audio, live text, asynchronous messaging), self-care tools, progress tracking, personalized resources and AI-assisted support.

It has four systems: **Patient application**, **Therapist application**, **AI & intelligent services**, **Administration & platform management**. You are building the **backend/API for all four**. Frontends come later and will consume the OpenAPI contract.

Design principles (they override convenience):

- AI supports; it never replaces the therapist. No diagnosis, no autonomous therapy, no pretending to be a therapist.
- Matching is a *recommendation*, not a clinical judgment.
- Patients own their data. Sharing with a therapist is explicit, scoped and revocable. Journals are private by default.
- Private therapist notes are separated — physically and logically — from anything patient-visible or AI-readable.
- Journal, mood, goals (including habits), worksheets and progress form **one** "therapeutic self-management" flow, not separate silos.
- The Safety layer is cross-cutting across the whole journey, not a screen. High-risk situations get human escalation.
- Privacy by design: least privilege, auditability, data minimization, no sensitive data in logs.

Core patient journey the API must support end to end:
register → onboarding → structured profile → therapist matching → select therapist → book appointment → therapy session → messaging → journal + mood tracking → therapist assigns worksheet → patient completes it → therapist reviews progress → AI personal RAG / smart journal → next session → continuous progress tracking. The Safety layer runs across all of it.

---

## 2. Decisions and stack

### 2.1 Decided by the product owner (do not change)

- **Stack:** Java + Spring Boot.
- **Scope:** the full functional spec, delivered in phased milestones (§8).
- **Data:** the backend runs on mock/synthetic data for now (demo). No real patient data and no real third-party credentials — but build it production-shaped, because retrofitting privacy is expensive.

### 2.2 Defaults chosen for you (change only through an ADR that explains why)

| Concern | Default |
|---|---|
| Build | Maven with wrapper (`./mvnw`); root package `com.theraply`; the latest Java LTS supported by the current stable Spring Boot (verify on start.spring.io / official docs, do not rely on memory) |
| Web | Spring MVC (not WebFlux); REST/JSON under `/api/v1`; OpenAPI via springdoc; errors as RFC 9457 Problem Details; virtual threads if supported and tests pass |
| Architecture | Modular monolith, package-by-feature, Spring Modulith for boundary verification and domain events; one deployable, one database |
| Database | PostgreSQL + Flyway (Hibernate `ddl-auto` = `validate` only); Spring Data JPA for aggregates, plain SQL for reporting and vector search; extensions `vector`, `btree_gist`, `pg_trgm` |
| Auth | Spring Security, stateless; short-lived JWT access tokens (asymmetric keys, `kid`) + rotating refresh tokens stored hashed with reuse detection; Argon2id (or bcrypt) password hashing; Google/Apple sign-in via ID-token verification; RBAC + resource-level policies |
| Real time | WebSocket (STOMP) for chat delivery, live text sessions and notifications; REST stays the source of truth |
| AI | Everything behind ports (§6). Claude through Spring AI's Anthropic integration or Anthropic's official Java SDK — verify what is current and decide in ADR-0002. Anthropic provides no embeddings model of its own (Voyage AI is its documented recommendation), so embeddings sit behind `EmbeddingPort`: a multilingual provider or local model, chosen in ADR-0002 |
| Integrations | Video, SMS/OTP, email, push, payments, file storage, calendar sync, identity-token verification, malware scan: each a port with a fake adapter (default in `demo`) and room for a real one |
| Testing | JUnit 5, AssertJ, Testcontainers (pgvector image as a Postgres-compatible substitute), Spring Security Test, Modulith tests, JaCoCo |
| Quality | Spotless (google-java-format), warnings as errors in CI, GitHub Actions unless told otherwise |
| Ops | Multi-stage Dockerfile + `docker-compose.yml` (app + Postgres/pgvector; MinIO optional), Actuator health/metrics, JSON logs with correlation IDs |
| i18n | API messages and notification templates i18n-ready. Assumption: en, fr, ar — confirm in Phase 0 |
| Money / time | Money = ISO-4217 currency + minor units (`long`), never floating point. Time = `Instant`/`timestamptz` in UTC, IANA zone per user, injected `Clock` |
| Naming | Use "patient" everywhere in code and API (the source material sometimes says "client") |

### 2.3 Profiles and the production safety guard

Profiles: `demo` (default: fake adapters, seed data, relaxed rate limits), `dev`, `test`, `prod`.

A `ProductionSafetyGuard` must **fail application startup under `prod`** if any of these is true: a fake adapter is active, demo seeding is enabled, default/dev secrets or encryption keys are in use, or crisis resources are unverified (§6.4).

---

## 3. Architecture rules

Each module is a top-level package under `com.theraply`, with its public API in the module root package and everything else internal.

| Module | Responsibility |
|---|---|
| `shared` | Kernel: errors, ids, clock, security utilities, encryption, pagination, i18n |
| `identity` | Accounts, authentication, roles, consents, preferences |
| `patients` | Patient profile and onboarding |
| `therapists` | Profiles, availability configuration, credentials, reviews |
| `care` | Patient↔therapist care relationships and data-sharing scopes — the authorization backbone |
| `matching` | Recommendations and therapist change requests |
| `scheduling` | Availability → slots, appointments, recurrence, calendar export |
| `messaging` | Conversations, messages, attachments, realtime |
| `sessions` | Live sessions (video/audio/text) and the post-session workflow |
| `clinical` | Private therapist notes (isolated) |
| `wellbeing` | Journal, mood, goals/activities/habits, worksheets, progress |
| `workspace` | Read models: therapist dashboard and patient workspace |
| `content` | Educational and self-care library |
| `ai` | LLM/embedding ports, personal RAG, smart journal, recommendations |
| `safety` | Risk assessment, incidents, escalation, crisis resources |
| `notifications` | In-app + channel delivery, preferences, reminders |
| `billing` | Plans, subscriptions, payments, entitlements |
| `admin` | User management, therapist verification, moderation, analytics |
| `audit` | Append-only access and decision log |

Rules:

1. **Layers inside a module:** `api` (controllers, request/response records) → `application` (use cases, transactions) → `domain` (entities, value objects, policies, pure logic) → `infra` (repositories, adapters). Domain code depends on neither web nor messaging.
2. **Module boundaries:** modules interact only through their public API package or domain events (`@ApplicationModuleListener`, persisted event publication). Never touch another module's repositories or entities. A test calling `ApplicationModules.verify()` must stay green.
3. **No entities over HTTP.** DTOs are records validated with Jakarta Validation; map explicitly (or MapStruct).
4. **Explicit state machines** for appointment, verification case, session, incident, subscription, worksheet assignment: enum + allowed-transition table + tests.
5. **Concurrency:** `@Version` optimistic locking on aggregates edited by several actors; database constraints for invariants (see scheduling); idempotency keys on booking, payment and message send.
6. **API conventions:** `/api/v1/...`, plural nouns, `page/size` pagination for admin lists and cursor pagination for messages/feeds, consistent filtering/sorting, `Idempotency-Key` on POSTs that create bookings or payments, 409 on conflicts, no sensitive data in URLs or query strings.
7. **External calls** always have a timeout, a retry policy where safe, and defined failure behavior (especially AI).

---

## 4. Non-negotiables (privacy, security, safety)

These override any phase plan. If a task would violate one, stop and say so.

- **N1 — Explicit authorization everywhere.** Every endpoint declares role + ownership + relationship rules. A therapist reaches a patient's data only through an ACTIVE care relationship and only within its sharing scopes. Maintain a parameterized authorization test matrix (role × endpoint) that fails when a new endpoint has no rule, and cover IDOR (guessing another user's IDs).
- **N2 — Private therapist notes are isolated.** They live only in `clinical`: separate tables (own schema), separate policy, encrypted, never returned by patient-facing endpoints, never indexed for search or RAG, never in exports/analytics unless a rule explicitly allows it. Write tests that prove their absence.
- **N3 — Journal privacy.** Private by default. Sharing is per entry, explicit, revocable and audited. Derived data (embeddings, insights) follows the source entry's visibility and is deleted when the entry is deleted or consent is withdrawn.
- **N4 — Consent gates.** Versioned consents (terms, privacy/data processing, AI processing, therapist data access, journal sharing) gate the features that need them. Withdrawing a consent stops the related processing and purges derived data through domain events.
- **N5 — Encryption of sensitive fields.** Encrypt at rest: journal bodies, private notes, worksheet answers, session summaries, and special-category preferences (religious/spiritual, cultural). Use AES-256-GCM via JPA converters and a `KeyProvider` port (dev key in demo, KMS-ready, key id stored per value for rotation). Special-category data is optional, excluded from analytics and logs, and used for matching only if the patient opts in. Message bodies: encryption conflicts with server-side search — write ADR-0003 before deciding; do not pick silently.
- **N6 — Audit log.** Append-only record of who accessed which patient's data (therapist/admin reads), exports, consent and sharing changes, safety decisions and admin actions. No update/delete API; the database should also block updates/deletes.
- **N7 — No sensitive data in logs, metrics, traces, error messages or URLs.** Log IDs and event types, never content. Override `toString()` on sensitive types and add a test that guards it.
- **N8 — Baseline hardening.** Bean Validation on all input; upload size limits + MIME allowlist + `ScanPort`; Bucket4j rate limits on auth/OTP/AI/search; lockout/backoff; strict CORS allowlist; security headers; secrets only from the environment; OTP expiry and attempt limits; refresh-token reuse detection.
- **N9 — Analytics are aggregate-only and de-identified.** No free text; small-cohort suppression (configurable k, default 5).
- **N10 — Age and eligibility.** Age verification is a policy port with a configurable minimum age (default 18, `TODO(legal-review)`), enforced at registration.
- **N11 — AI guardrails.** Consent-gated; patient-scoped retrieval enforced in SQL from the authenticated principal (never in a prompt or request body); safety-checked input and output; no diagnosis; clear automated-system disclosure (§6).
- **N12 — Data-subject rights.** Patient data export and account erasure/anonymization (including vectors, insights and attachments) in Phase 11. The source spec does not list them, but the consent model implies them (`TODO(legal-review)`).
- **N13 — Fail safe.** If the safety classifier or the AI provider fails, AI paths fail closed (no AI answer, safe fallback message with resources). Human-to-human messaging is never blocked by safety checks — it is flagged and escalated instead.

---

## 5. Module specifications

Field lists are starting points, not schema mandates. API lists are sketches: design the exact contract in each phase plan and get it approved. "Tests" lists what must be covered beyond the usual happy paths.

### 5.1 identity

**Data:** `User` (id, email unique/normalized, passwordHash?, role PATIENT|THERAPIST|ADMIN, status PENDING|ACTIVE|SUSPENDED|DELETED, locale, timeZone, country, phoneNumber, phoneVerifiedAt, dateOfBirth/ageVerifiedAt, createdAt, lastLoginAt) · `ExternalIdentity` (provider GOOGLE|APPLE, subject) · `RefreshToken` (hash, family, expiresAt, revokedAt) · `OtpChallenge` · `Consent` (type, version, grantedAt, withdrawnAt) · `NotificationPreference` (type × channel × enabled).
**Rules:** email + password sign-up; Google/Apple sign-in through an `IdentityTokenVerifier` port; phone verification through an `OtpSender` port; age-policy check; terms + privacy consent required before ACTIVE; therapist accounts stay PENDING until admin verification (§5.16); admin accounts come only from bootstrap or another admin; country, preferred language and time zone captured at sign-up.
**API:** `POST /auth/register|login|refresh|logout` · `POST /auth/oauth/{provider}` · `POST /auth/phone/otp/request|verify` · `GET|PATCH /me` · `GET|PUT /me/preferences` · `GET|POST /me/consents` · `DELETE /me/consents/{type}` (withdraw).
**Tests:** refresh rotation + reuse detection, lockout, OTP limits, consent-withdrawal events.

### 5.2 patients

**Data:** `PatientProfile` (userId, ageRange, preferred therapist gender + strength MUST|PREFER|NONE, preferred therapist languages + strength, cultural preferences*, religious/spiritual considerations*, communication style, preferred formats VIDEO|AUDIO|TEXT, concerns[], onboarding goals[], approach preferences[], onboardingCompletedAt). (* special-category: optional, encrypted, N5.)
**Vocabularies (controlled lists, shared with therapist profiles, i18n labels):** concerns — anxiety, depression, stress, relationship problems, grief, trauma, self-esteem, work/school stress, sleep, family problems. Goals — manage anxiety, improve relationships, improve sleep, develop coping mechanisms, process grief, improve confidence (+ free text). Approaches — CBT, DBT, ACT, mindfulness, psychodynamic, solution-focused.
**Rules:** onboarding is resumable (partial saves) and produces a *structured profile snapshot* consumed by matching.
**API:** `GET|PUT /patients/me/profile` · `PATCH /patients/me/onboarding/{step}` · `POST /patients/me/onboarding/complete` · `GET /reference/{vocabulary}`.

### 5.3 therapists

**Data:** `TherapistProfile` (userId, displayName, photoRef, bio, credentials[], licenseNumber, licenseAuthority, licenseExpiresAt, specializations[] (same vocabulary as patient concerns), approaches[], yearsExperience, languages[], clientPopulations[], gender, sessionTypes[] with duration + price (Money), acceptingNewPatients, maxActivePatients?, aggregateRating) · `TherapistReview` (patientId, therapistId, rating 1–5, comment, status PUBLISHED|HIDDEN).
**Rules:** discovery lists only therapists with verification VERIFIED and an active account; credential edits re-trigger verification; only patients with ≥ 1 COMPLETED session may review, one review per patient per therapist (editable); reviews are moderatable (§5.16).
**API:** `GET /therapists` (filters, sort, pagination) · `GET /therapists/{id}` · `GET|PUT /therapists/me/profile` · `POST|GET /therapists/{id}/reviews`.

### 5.4 care

**Data:** `CareRelationship` (patientId, therapistId, status ACTIVE|ENDED, startedAt, endedAt, endedBy, endReasonCode) · `SharingScope` (relationshipId, scope INTAKE|MOOD|GOALS|WORKSHEETS|SESSION_SUMMARIES, granted). Journal sharing is per entry (§5.10), not a scope.
**Public API for other modules:** `CareAccessPolicy.canAccess(therapistId, patientId, scope)`.
**Rules:** default = one ACTIVE relationship per patient (partial unique index; revisit via ADR). Scopes are set at start with explicit patient confirmation (defaults from config) and editable at any time; every change is audited. Ending a relationship revokes the therapist's access immediately, except to what they authored (private notes; retention/transfer is `TODO(legal-review)`, default: stays with the authoring therapist and is not visible to the next one). The patient's own data (goals, journal, progress) stays with the patient account.
**API:** `POST /care/relationships` (therapistId + scopes) · `GET /care/relationships/me` · `PUT /care/relationships/{id}/scopes` · `POST /care/relationships/{id}/end`.
**Tests:** access revocation on end/switch, scope enforcement, concurrent start.

### 5.5 matching

**Data:** `MatchRun` (patientId, profileSnapshot, algorithmVersion, createdAt) · `MatchResult` (runId, therapistId, score, factorBreakdown, rank) · `TherapistChangeRequest` (patientId, currentRelationshipId, reason (patient-private), status, resolvedAt).
**Rules:** algorithm v1 in §6.1. Output is always presented as a recommendation with reasons and a disclaimer.
**API:** `POST /matching/runs` (uses stored profile + optional overrides) · `GET /matching/runs/{id}` · `POST /matching/change-requests` (optional reason → updated preferences → new run) · `POST /matching/change-requests/{id}/select` (choose the new therapist: ends the old relationship and starts the new one in one transaction).

### 5.6 scheduling

**Data:** `AvailabilityRule` (therapistId, dayOfWeek, startLocalTime, endLocalTime, slotMinutes, bufferMinutes, sessionTypes, validFrom/To) · `AvailabilityException` (therapistId, start, end, type BLOCK|EXTRA, note) · `Appointment` (patientId, therapistId, startAt, endAt, patientZone, format VIDEO|AUDIO|TEXT, status REQUESTED|CONFIRMED|CANCELLED|COMPLETED|NO_SHOW|RESCHEDULED, seriesId?, cancelledBy, cancelReason, priceSnapshot) · `AppointmentSeries` (weekly/biweekly, until/count, start date).
**Rules:**
- Slots = rules − exceptions − existing appointments, computed in the therapist's zone, returned as UTC instants; DST-safe.
- Double-booking is prevented **in the database** (Postgres exclusion constraint with `btree_gist` on therapist + `tstzrange` for active statuses) and handled gracefully (409 with alternative slots).
- Booking requires an ACTIVE care relationship (selection creates it before the first booking).
- Configurable policies: minimum notice, cancellation window, reschedule limits; per-therapist choice between auto-confirm (default) and manual accept.
- Recurring series generate occurrences up to a rolling horizon; conflicting occurrences are skipped and reported; editing a series affects future occurrences only.
- Calendar: ICS export per appointment and a per-user subscription feed (signed token); Google/Outlook sync is a port with a fake adapter.
**API:** `GET /therapists/{id}/slots?from&to&format` · `POST /appointments` · `GET /appointments` · `POST /appointments/{id}/reschedule|cancel|confirm` · `POST /appointments/series` · `GET|PUT /therapists/me/availability` · `POST|DELETE /therapists/me/availability/exceptions` · `GET /me/calendar.ics`.
**Tests:** DST transitions (e.g. `Europe/Paris`, `America/New_York`), concurrent-booking race (two threads → exactly one wins), recurrence generation, policy windows.

### 5.7 messaging

**Data:** `Conversation` (careRelationshipId, status OPEN|READ_ONLY) · `Message` (client-generated UUID id for idempotency, conversationId, senderId, type TEXT|VOICE|ATTACHMENT, body?, attachmentId?, sentAt, readAt?) · `Attachment` (storageKey, mime, sizeBytes, durationSeconds?, scanStatus).
**Rules:** one conversation per care relationship; it becomes READ_ONLY when the relationship ends (patient keeps history, therapist access per care rules). Idempotent send, read receipts, cursor pagination, in-conversation search via Postgres full-text + trigram (multilingual; subject to ADR-0003). Attachments through `FileStoragePort` (local disk in demo, S3-compatible later) with size/MIME limits and `ScanPort`; voice messages are audio attachments with duration.
**Realtime:** STOMP over WebSocket; JWT-authenticated handshake; authorization on every subscribe and send; clients can resync via cursor.
**Safety hook:** publish `MessageSent` for assessment — flag/escalate only, never block (N13).
**API:** `GET /conversations` · `GET /conversations/{id}/messages?cursor` · `POST /conversations/{id}/messages` · `POST /conversations/{id}/read` · `GET /conversations/{id}/search?q` · `POST /attachments` · `GET /attachments/{id}` (authorized, short-lived access).
**Tests:** access after relationship end, idempotent resend, cursor stability, WebSocket authorization (subscribing to someone else's conversation is refused).

### 5.8 sessions

**Data:** `TherapySession` (appointmentId, mode VIDEO|AUDIO|TEXT, status SCHEDULED|WAITING|IN_PROGRESS|COMPLETED|MISSED|CANCELLED|TECH_FAILURE, roomRef, startedAt, endedAt, durationSeconds) · `SessionEvent` (join/leave/connection quality) · `SessionSummary` (patient-visible fields written by the therapist) · `SessionWrapUp` (checklist: summary, private note, goal updates, worksheet assigned, next appointment).
**Rules:**
- The join window opens N minutes before start (config). A `VideoPort` creates rooms and issues short-lived join tokens; media never passes through our backend (fake adapter in demo). Audio-only sessions reuse the room with video disabled. Live text sessions use a WebSocket channel tied to the session.
- Session info exposed to clients: timer, connection status, participants, end-session control (therapist).
- A job marks MISSED / NO_SHOW when nobody joins within the grace period.
- **No recording and no transcription** (out of scope; legal and consent implications).
- After COMPLETED, the therapist wrap-up flow is: session summary → private note → goals updated → worksheet/exercise assigned → next appointment. Sessions with an incomplete wrap-up surface on the therapist dashboard.
**API:** `POST /sessions/{id}/join` · `POST /sessions/{id}/end` · `GET /sessions/{id}` · `PUT /sessions/{id}/summary` · `GET /sessions/{id}/wrap-up` · WebSocket topic `/topic/sessions/{id}`.
**Tests:** state-machine transitions, join-window enforcement, token scope and expiry, no-show job.

### 5.9 clinical (private therapist notes)

**Data:** `PrivateNote` (therapistId, patientId, sessionId?, content encrypted, createdAt, updatedAt, revision).
**Rules:** only the authoring therapist can read or write; never joined into patient-facing queries; edits append revisions; every read is audited (N2, N6). The UI-level distinction "patient-visible information vs private therapist information" must be unmistakable in the API shape (separate resources, separate policies).
**API:** `POST|GET|PUT /clinical/patients/{patientId}/notes`.
**Tests:** absence proofs (patient endpoints, exports, RAG index, analytics never contain notes), audit on read, access after switch.

### 5.10 wellbeing (the "therapeutic self-management" flow)

All sub-areas share patient ownership and one `SharingPolicy` check; therapist reads follow care scopes (MOOD, GOALS, WORKSHEETS, SESSION_SUMMARIES) and are audited. Journal entries are visible to a therapist only when explicitly shared.

- **Journal:** `JournalEntry` (patientId, title, body encrypted, mood, tags[], createdAt, `JournalShare` per entry, revocable). Example tags: anxiety, university, family, work, relationships.
- **Check-ins:** `CheckIn` (patientId, at, mood, anxiety, stress, sleep, energy, social activity, exercise, personal-goal note). Medication tracking sits behind a feature flag that is OFF by default (`TODO(legal-review)`).
- **Progress visualization:** series endpoints returning bucketed (day/week/month) min/avg/max per metric and goal-progress rollups, computed in SQL. The frontend draws the charts.
- **Goals, habits, progress:** `Goal` (title, category, targetDate, status) → `GoalActivity` (habit/task, recurrence) → `ActivityLog` → weekly `GoalProgress` → therapist `GoalReview`. Goals can link to journal entries, check-ins, worksheets and sessions. One model — no separate "habits" or "progress" silos.
- **Worksheets:** `WorksheetTemplate` (library, versioned, i18n, structured field definitions; seed the CBT thought record: situation → automatic thought → emotion → evidence for → evidence against → alternative thought) · `WorksheetAssignment` (ASSIGNED|IN_PROGRESS|SUBMITTED|REVIEWED, dueAt) · `WorksheetSubmission` (answers encrypted) · `WorksheetReview`. Therapists can create custom templates.

**API:** `/journal/entries` CRUD + `POST|DELETE /journal/entries/{id}/share` · `/checkins` + `GET /progress/series?metric&from&to&bucket` · `/goals` CRUD + `/goals/{id}/activities|logs|reviews` · `/worksheets/templates` · `/worksheets/assignments` (therapist assigns and reviews; patient lists and submits).
**Tests:** sharing/revocation, scope enforcement per sub-area, series bucketing across time zones, goal↔activity linkage, worksheet lifecycle.

### 5.11 workspace (read models for the therapist app)

**Dashboard:** today's sessions, upcoming sessions, unread messages, recent activity, schedule, and **patients requiring attention**. Attention is rule-based (never AI-inferred) with configurable rules — open safety flag, overdue worksheet, missed check-ins beyond N days, sustained mood decline over the last M check-ins, no contact beyond X days — and every item states its reason.
**Patient workspace:** profile, intake, goals, sessions, messages, journal (shared entries only), mood history, worksheets, habits, progress, and a link to that therapist's own private notes. Each section enforces its scope independently.
**API:** `GET /workspace/dashboard` · `GET /workspace/patients` · `GET /workspace/patients/{id}` (+ sub-resources).
**Tests:** part of the N1 authorization matrix; scope revoked ⇒ section disappears.

### 5.12 content

**Data:** `ContentItem` (type ARTICLE|VIDEO|COURSE|WEBINAR|GUIDED_EXERCISE, title, summary, body or url, topics[], language, status DRAFT|PUBLISHED|ARCHIVED, author, publishedAt, durationMinutes) · `ContentProgress`. Article topics from the spec: anxiety, depression, stress, relationships, sleep, grief, self-esteem.
**Rules:** authoring by admin (and therapists if enabled); patients see PUBLISHED only; search by topic/language/type; no video hosting (URLs only). Personalization comes from `ai` in Phase 10, with a rule-based fallback (topics from concerns + goals).
**API:** `GET /content` · `GET /content/{id}` · `GET /content/recommended` · `POST|PUT /admin/content`.

### 5.13 notifications

**Data:** `Notification` (recipientId, type, payload, channels, status, scheduledFor, sentAt, readAt) + i18n templates; preferences live in `identity`.
**Types:** patient — upcoming session, therapist replied, worksheet reminder, weekly reflection reminder, mood check-in, appointment changes. Therapist — new patient message, worksheet completed, upcoming session, appointment changes, safety-related (per escalation policy).
**Rules:** channels IN_APP (persisted + realtime), EMAIL, SMS, PUSH via ports (fakes write to an outbox). Payloads never carry sensitive content (IDs and deep links only — no message or journal text). Reminder scheduling is idempotent (`@Scheduled` + DB lock, ShedLock-ready). Safety notifications follow the escalation policy and bypass mute settings on the in-app channel.
**API:** `GET /notifications` · `POST /notifications/{id}/read` · `POST /notifications/read-all`.
**Tests:** no-sensitive-content check on every payload, reminder idempotency, preference filtering.

### 5.14 billing

The business model is undecided; build the **mechanism**, not a fixed policy. It must be able to express: pay-per-session, monthly subscription, therapist-specific pricing, student plan, premium AI/self-care tier, organization/university plans.
**Data:** `Plan` (code, priceMinor, currency, interval, features[], audience PATIENT|STUDENT|ORGANIZATION) · `Subscription` (subject, planId, status TRIALING|ACTIVE|PAST_DUE|CANCELLED|EXPIRED, period) · `Payment` (payerId, amountMinor, currency, status, providerRef, purpose SUBSCRIPTION|SESSION) · `Invoice` · minimal `Organization` + membership for organization plans.
**Rules:** `EntitlementService.canUse(user, feature)` is consulted by messaging, sessions, AI and content; `PaymentPort` has a fake gateway with a simulated-webhook endpoint in demo; payment operations are idempotent; refunds follow the cancellation policy.
**API:** `GET /billing/plans` · `POST /billing/subscriptions` · `POST /billing/subscriptions/{id}/cancel` · `POST /billing/payments/session` · `GET /billing/invoices` · `POST /billing/webhooks/{provider}`.
**Tests:** subscription state machine, idempotent webhooks, entitlement gating.

### 5.15 safety

Data (`RiskAssessment`, `SafetyIncident`, `EscalationPolicy`, `CrisisResource`), behavior and tests are specified in §6.4.
**API:** `GET /safety/resources?country&lang` (public) · `GET /admin/safety/incidents` · `POST /admin/safety/incidents/{id}/acknowledge|resolve` · `GET|PUT /admin/safety/resources`. Assessment itself is an in-process call (`SafetyService`), not a public endpoint.

### 5.16 admin

- **User management:** list/search by role and status; suspend/reactivate; verification status (email, phone, age). Admins cannot read message bodies, journals or notes by default; sensitive content is reachable only inside a moderation case, with a stated reason, and audited.
- **Therapist verification:** `VerificationCase` (therapistId, status PENDING|IN_REVIEW|VERIFIED|REJECTED|EXPIRED|SUSPENDED, document metadata + storage refs, licenseExpiresAt, reviewerId, notes, decidedAt). A nightly job flags licenses expiring in 30/7 days and removes expired therapists from discovery.
- **Moderation:** `Report` (reporterId, targetType USER|MESSAGE|REVIEW|CONTENT, targetId, reason, status) · `ModerationCase` (assignee, actions DISMISS|WARN|HIDE|SUSPEND, timeline). Reported message content is snapshotted at report time and viewable only inside the case. Links to safety incidents; covers abuse and support-related reports and messages requiring escalation.
- **Analytics:** overview + time series for total/active users, therapists, sessions, messages, average session duration, retention (weekly cohorts), appointments, cancellations. Nightly snapshot table (`daily_platform_metrics`); aggregate-only with small-cohort suppression (N9).
**API sketch:** `/admin/users` · `/admin/therapists/verification` · `/admin/moderation/reports|cases` · `/admin/analytics/overview|timeseries`.
**Tests:** verification state machine, expiry job, admin cannot read sensitive content outside cases, suppression rules.

### 5.17 audit

**Data:** `AuditEvent` (occurredAt, actorId, actorRole, action, resourceType, resourceId, subjectPatientId?, outcome, ipHash, correlationId).
**Rules:** written through `AuditService.record(...)` and an `@Audited` annotation (AOP) on sensitive reads; admin read API with strict filters; append-only, enforced by database permissions or triggers.

---

## 6. AI and safety implementation

### 6.0 Ports, fakes, resilience

- **Ports:** `LlmPort` (system prompt, messages, model id per use case, token limit, timeout, optional response schema) · `EmbeddingPort` (texts → vectors + model id + dimension) · `VectorIndexPort` (upsert/delete/search; a patient filter is mandatory in the method signature). The pgvector implementation lives in `ai.infra`.
- **Fakes** are deterministic (hash-based embeddings; LLM outputs keyed by prompt-template id) so tests and the demo run fully offline. Real adapters are selected by configuration, with API keys from the environment. Model ids are configuration per use case (RAG, journal analysis, safety classifier) — look up current model names in Anthropic's docs instead of hard-coding from memory.
- **Prompts** live in `src/main/resources/prompts/`, versioned. Log template id/version, model, latency and token counts — never prompt or completion content.
- **Resilience:** timeouts, one retry on transient errors, circuit breaker (Resilience4j), per-user rate limits and daily budget caps on AI endpoints.
- **Embeddings hygiene:** rows store `embedding_model` and `dimension`; switching models requires a re-embedding job (provide a reindex command). Assume en/fr/ar content: the embedding choice must retrieve well across those languages, and a small multilingual retrieval fixture must exist.

### 6.1 Therapist matching (v1 — deterministic and explainable)

1. Build the structured patient profile snapshot from onboarding.
2. **Hard filters:** therapist VERIFIED, active, accepting new patients; language overlap when the patient marked language MUST; session-format overlap; gender when strength is MUST; capacity.
3. **Score** = weighted sum of normalized factors, weights in configuration (sum to 1): concern↔specialization overlap, approach overlap, language, availability within N days, price fit (if a budget is given), communication-style/cultural fit *only if the patient opted in*, and semantic similarity between the patient's free-text goals and the therapist's bio/approach text via `EmbeddingPort` (0 when there is no free text).
4. Return the top N (default 5) with a per-factor breakdown, user-facing "why this match" reasons, and a disclaimer that this is a recommendation, not a clinical judgment. Deterministic tie-break (availability, then id) — no hidden popularity bias.
5. Persist the run (`algorithmVersion` + snapshot) for reproducibility.
6. Therapist change reuses the flow with updated preferences; the stated reason is patient-private and never shown to therapists.
**Tests:** golden fixtures, property test "hard filters are never violated", weights sum to 1, semantic factor disabled cleanly when embeddings are unavailable.

### 6.2 Personal RAG (the patient's private knowledge space)

- **Allowed sources:** the patient's own journal entries, goals, check-ins, worksheet submissions, session summaries visible to the patient, and therapist-approved shared information. **Never private therapist notes.**
- **Ingestion** through domain events (`JournalEntryCreated/Updated/Deleted`, …): chunk (~300–500 tokens with overlap), embed, upsert with metadata `{patientId, sourceType, sourceId, createdAt, visibility}`; idempotent; deletes propagate; consent withdrawal purges everything for that patient.
- **Retrieval:** the `patientId` filter is applied inside the SQL query by the repository from the authenticated principal — never from the prompt or request body. Allowed source types are filtered. Top-k plus a similarity threshold; when nothing relevant is found, say so.
- **Generation:** a versioned system prompt requires answering only from the provided excerpts, citing entries (date/title), no diagnosis or medical advice, encouraging reflection. Treat excerpts and the user's question as untrusted data (delimit them; ignore embedded instructions).
- **Flow:** question → safety(input) → retrieve → LLM → safety(output) → `{answer, citations[], disclaimer}`. Q&A is not persisted by default (ADR if that changes).
- **Example use:** "What helped me feel better last month?" → grounded summary of the relevant entries. Purpose: personalized reflection and retrieval, not diagnosis or autonomous therapy.
**Tests:** cross-patient isolation (patient A never retrieves B's chunks, including adversarial queries and forged IDs); notes never indexed; deletion/withdrawal purges vectors; a prompt-injection sentence inside a journal entry does not alter behavior (verify prompt structure with the fake LLM).

### 6.3 Smart Journal (opt-in)

- On entry create/update, if the patient enabled it **and** AI consent is active: async job → LLM returns strict JSON — emotions (controlled vocabulary + intensity 0–1), themes, possible triggers, optional reflection prompts. Validate against a schema, retry once, otherwise mark FAILED. No free-form diagnostic labels: emotion and theme vocabularies are controlled.
- **Aggregation** (weekly personal dashboard: stress, anxiety, sleep, social…, and recurring-pattern detection) is computed with SQL over stored insights, not by the LLM.
- Insights follow the source entry's visibility; deleting an entry deletes its insight and vectors.
- Responses carry a `disclaimer`: reflection and pattern exploration, not a diagnosis.

### 6.4 Safety Agent (cross-cutting)

- **Contract:** `SafetyService.assess(SafetyInput{source, patientId, text, language, context})` → `RiskAssessment{level NONE|LOW|ELEVATED|HIGH|IMMINENT, categories[], confidence, recommendedAction}`.
- **Two layers:** (1) a deterministic rule layer with a multilingual lexicon in resources (en/fr/ar) — fast and auditable; (2) an LLM classifier through `LlmPort` with strict JSON output for nuance. Final level = the higher of the two. Prompts and lexicon are versioned; both carry `TODO(clinical-review)` before any real use.
- **Where it applies:** input *and* output of every AI feature (blocking); journal entries and messages (non-blocking: flag/escalate). Never block human-to-human messaging.
- **Actions by level** (configurable `EscalationPolicy`, `TODO(clinical-review)`): NONE/LOW continue · ELEVATED continue + supportive resources + notify the therapist per policy · HIGH stop the AI interaction, show crisis resources, open a `SafetyIncident`, notify the therapist and the clinical-review queue · IMMINENT same + urgent flag. Incident lifecycle: OPEN → ACKNOWLEDGED → IN_REVIEW → RESOLVED, with timestamps for SLA tracking. Every decision is audited.
- **Fail closed** on AI paths (N13): classifier or provider failure/timeout ⇒ no AI answer, a safe fallback message with resources, and a `SAFETY_DEGRADED` incident logged.
- **Crisis resources are data** (`CrisisResource`: country, language, type, name, contact, hours, verifiedBy, verifiedAt). Seed only rows clearly marked PLACEHOLDER; **do not invent real hotline numbers**. In `prod` the API refuses to serve unverified resources (part of `ProductionSafetyGuard`).
- The system never diagnoses, never presents itself as a therapist, and discloses that it is automated.
- **Test fixtures:** short, neutral, non-graphic synthetic phrases with no method details. Test pipeline behavior (blocking, resource inclusion, incident creation, fail-closed), not clinical accuracy.
- Design the protocol with qualified mental-health professionals and applicable regulations before any real-world use.

---

## 7. Demo mode (fakes and seed data)

- **`DemoDataSeeder`** (`demo` profile only; idempotent; deterministic random seed): ~15 therapists (mixed languages, approaches, genders, prices, availability; verification states including PENDING and EXPIRED), ~40 patients at different stages (fresh, onboarded, matched, in therapy), 60 days of check-ins, journals, goals, worksheets, past and upcoming appointments, messages, ~30 content items in several languages, plans, and one admin. Names are obviously synthetic, emails use `@example.test`, no real-looking personal data.
- **Credentials:** documented in the README for the demo profile only. A fixed OTP (`123456`) exists only in `demo`.
- **Fake adapters:** `FakeLlm`, `FakeEmbedding`, `FakeVideoProvider` (placeholder room URL + token), `FakeSmsSender` / `FakeEmailSender` (write to a `dev_outbox` table exposed by a demo-only endpoint), `FakePaymentGateway` (+ webhook simulator), `FakeIdentityVerifier`, `LocalFileStorage`, `NoopScanner`.
- **Demo utilities (demo profile only):** `POST /demo/reset` re-seeds; optional `POST /demo/clock` moves the injected `Clock` so reminders and no-show jobs can be demonstrated.
- The demo must run with `docker compose up` and no API keys. Real adapters are opt-in through environment variables.

---

## 8. Phased plan

Every phase: plan → implement → test → document → report (§10) → wait for review. Later phases may be re-ordered only through an ADR.

### Phase 0 — Foundation
**Build:** Maven project and module skeletons with the Modulith verification test · Docker Compose (Postgres + pgvector) · Flyway baseline with extensions (`vector`, `btree_gist`, `pg_trgm`) · profiles + `ProductionSafetyGuard` · Problem Details error model and validation · OpenAPI · security baseline (JWT infrastructure, method security, CORS, headers) · injected `Clock` · encryption converter + `KeyProvider` · audit skeleton · i18n plumbing · JSON logging with correlation IDs · Testcontainers base classes · Spotless · CI · README · `CLAUDE.md` · `docs/PROGRESS.md` · ADRs: 0001 architecture, 0002 AI stack and embeddings, 0003 message encryption vs search, 0004 auth/token design, 0005 roles (propose `SUPPORT` / `CLINICAL_REVIEWER` only if the escalation flow needs them).
**Done when:** `./mvnw verify` is green from a clean checkout · `docker compose up` starts the app · health and OpenAPI are reachable · the Modulith verification test passes · ADRs are written · I have approved.

### Phase 1 — Identity, consent, preferences (§5.1)
**Build:** registration/login/refresh/logout, Google/Apple via the fake verifier, phone OTP, age policy, consents (with withdrawal events), preferences, roles, admin bootstrap.
**Done when:** the auth flows are covered including refresh reuse detection, lockout and OTP limits · consent withdrawal emits events · the first version of the authorization test matrix exists.

### Phase 2 — Patient onboarding, therapist profiles, verification (§5.2, §5.3, §5.16 verification)
**Build:** controlled vocabularies · resumable onboarding producing a profile snapshot · therapist profile CRUD · verification workflow + license-expiry job · discovery with filters · seed therapists.
**Done when:** therapist registers → PENDING → admin verifies → appears in discovery; an expired license hides the therapist; onboarding produces a snapshot; the authorization matrix covers every new endpoint.

### Phase 3 — Matching, care relationships, therapist switching (§5.4, §5.5, §6.1)
**Build:** matching v1 · care module with scopes · therapist selection · change-request flow.
**Done when:** golden matching tests pass · selecting a therapist creates an ACTIVE relationship with scopes · switching ends the old therapist's access immediately while the patient's data stays · revocation tests pass.

### Phase 4 — Scheduling (§5.6)
**Build:** availability rules/exceptions · slot computation · booking with the database exclusion constraint · reschedule/cancel policies · recurring series · ICS export · reminder events.
**Done when:** the concurrent-booking test passes · DST cases pass · recurrence and policy windows are tested · therapist calendar views work.

### Phase 5 — Messaging and notifications (§5.7, §5.13)
**Build:** conversations, messages, attachments, read receipts, cursor pagination, search, WebSocket delivery · notification center, preferences, fake channels, reminder scheduler · ADR-0003 decision implemented.
**Done when:** two authenticated clients exchange messages live and can resync via cursor · a conversation becomes READ_ONLY when the relationship ends · notifications fire for appointment changes and new messages · a test proves notification payloads carry no sensitive content.

### Phase 6 — Live sessions, session management, private notes, reviews (§5.8, §5.9, §5.3 reviews)
**Build:** session lifecycle with `VideoPort` (fake) · audio and live-text modes · no-show job · summaries and wrap-up workflow · private notes · therapist reviews.
**Done when:** a session runs end to end in demo · wrap-up state is tracked · private notes pass the absence proofs and audit-on-read tests.

### Phase 7 — Wellbeing and therapist workspace (§5.10, §5.11)
**Build:** journal with per-entry sharing · check-ins and progress series · goals/activities/logs/reviews · worksheet library and lifecycle · dashboard and patient workspace.
**Done when:** journal sharing and revocation work · series endpoints are correct across time zones · the worksheet flow assign → submit → review works · the workspace enforces scopes (matrix tests) · every "requires attention" item shows its reason.

### Phase 8 — Content and billing (§5.12, §5.14)
**Build:** content CRUD/search/progress · plans, subscriptions, payments, entitlements, fake gateway + webhook simulator.
**Done when:** entitlements gate at least messaging, sessions and AI features · simulated webhooks drive subscription state · payment operations are idempotent.

### Phase 9 — Safety and moderation (§5.15, §5.16 moderation, §6.4)
**Build:** safety pipeline, incidents, escalation policy, crisis resources · moderation reports/cases · hooks into messaging and journal (non-blocking) and a blocking guard for AI.
**Done when:** the incident lifecycle works · fail-closed behavior is tested · seeded resources are flagged unverified · admins cannot read sensitive content outside moderation cases.

### Phase 10 — AI services (§6.0–§6.3)
**Build:** real and fake adapters · personal RAG · Smart Journal · the semantic factor in matching · content recommendations.
**Done when:** RAG isolation and private-notes-absence tests pass · Smart Journal insights and the weekly dashboard work · every AI endpoint goes through consent + safety + rate limits · the demo works offline with fakes · real adapters can be exercised with an API key from the environment.

### Phase 11 — Analytics, privacy tooling, hardening (§5.16 analytics, N9, N12)
**Build:** analytics snapshots and admin endpoints · patient data export and account erasure/anonymization · security review checklist · dependency scanning · performance smoke test · OpenAPI polish · demo script · runbook.
**Done when:** analytics are aggregate-only with suppression tests · erasure removes rows, vectors and attachments · `ProductionSafetyGuard` is verified · README and runbook are complete.

---

## 9. Definition of done (every slice and phase)

- `./mvnw verify` passes locally and in CI; formatting is clean; no new compiler warnings.
- New endpoints: accurate OpenAPI, an authorization rule and a matrix test, validation and error cases tested.
- Unit tests for domain logic; Testcontainers integration tests for repositories and flows; concurrency tests wherever this brief calls for them; ≥ 80% line coverage on `domain` and `application` packages (JaCoCo — do not game it).
- Forward-only Flyway migrations, exercised from an empty database in tests.
- Docs: an ADR for every significant decision; `docs/PROGRESS.md` updated; `CLAUDE.md` updated if a convention changed; README run instructions still correct.
- No secrets, no real personal data, no sensitive data in logs; every `TODO` carries a phase or review tag.

## 10. Reporting format (end of each phase)

1. What was built (modules, endpoints, migrations).
2. How to run and verify it (exact commands).
3. Test coverage: what is covered, what is not.
4. Decisions and ADRs.
5. Deviations from this brief, and why.
6. Open questions and `TODO(*-review)` items.
7. Proposed plan for the next phase.

## 11. First task — do this now, and only this

1. Read this brief fully, and `docs/spec.md` if present. Check the environment (Java, Maven wrapper, Docker) and tell me what is missing.
2. **Do not write application code yet.** Produce the Phase 0 plan: repository layout, module skeletons, dependency list with verified current versions, migration plan, ADR outlines, CI plan, and up to 5 questions, each with your recommended answer (for example: Java version, root package, repository host/CI, supported languages).
3. Stop and wait for my approval. After approval, implement Phase 0 following §0.

---

## Appendix A — Out of scope for now

Frontend · audio/video recording or transcription · real video, payment and SMS providers · group therapy (mentioned once in the billing tree of the source spec but never defined — do not design it until specified) · clinical decision support or diagnosis · e-prescribing · insurance and EHR integrations · multi-region deployment · microservices.

## Appendix B — Ambiguities in the spec and how this brief resolves them (revisit if wrong)

- One ACTIVE therapist per patient at a time.
- Journal sharing is per entry; intake, mood, goals, worksheets and session summaries are shared per care-relationship scope.
- Medication tracking exists behind a feature flag that is OFF.
- "Groups" is undefined → out of scope (Appendix A).
- Roles beyond PATIENT / THERAPIST / ADMIN are proposed in ADR-0005, not assumed.
- The business model is undecided → billing implements mechanisms, not a fixed policy.
- Supported languages (en/fr/ar) and the minimum age (18) are assumptions to confirm.
- Data-subject rights (export, erasure) and the audit log are additions beyond the source spec, required by the privacy model.
- The source spec says "client" in places; this brief uses "patient" consistently.