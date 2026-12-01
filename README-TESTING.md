# Theraply — Test campaign

A complete software test campaign on **Theraply**, an AI-assisted online therapy platform: the
strategy, the toolchain, the tests at every level, the results, the anomalies found, and an
experiment measuring what an integrated test workflow gains over a scattered one.

> Campaign run on 18–19 October 2026, on branch `test/campaign`. Synthetic data only, never real
> patient data. Every tool is free / open source. The AI is **real** (no mocked LLM).

---

## Contents

1. [At a glance](#1-at-a-glance)
2. [The system under test](#2-the-system-under-test)
3. [Ground rules](#3-ground-rules)
4. [How the campaign was run: 11 phases](#4-how-the-campaign-was-run-11-phases)
5. [Theoretical framework](#5-theoretical-framework)
6. [Requirements, test cases and traceability](#6-requirements-test-cases-and-traceability)
7. [The toolchain](#7-the-toolchain)
8. [Test infrastructure](#8-test-infrastructure)
9. [The tests, level by level](#9-the-tests-level-by-level)
10. [Continuous integration (Jenkins)](#10-continuous-integration-jenkins)
11. [Reporting and centralisation](#11-reporting-and-centralisation)
12. [Results](#12-results)
13. [Anomalies](#13-anomalies)
14. [Research contribution: scattered vs integrated workflow](#14-research-contribution-scattered-vs-integrated-workflow)
15. [Limits](#15-limits)
16. [Recommendations](#16-recommendations)
17. [Other deliverables](#17-other-deliverables)
18. [Where everything is](#18-where-everything-is)
19. [How to reproduce](#19-how-to-reproduce)

---

## 1. At a glance

| | |
|---|---|
| Requirements extracted | **97** (`REQ-PAT`, `REQ-THE`, `REQ-IA`, `REQ-ADM`, `REQ-NF`) |
| Test cases | **157** in 4 Kiwi TCMS plans (unit, integration/API, system, acceptance) |
| Requirement coverage | **97 / 97** covered and executed (100 %) |
| Automated | **145 cases (92 %)**; 12 manual, each with a written justification |
| Reference build (`2026-10-19`, real AI) | **135 passed · 16 failed · 0 blocked · 6 not run** |
| JUnit suite | **867 tests** (803 existing + 64 written in the campaign) |
| Code coverage (JaCoCo) | **86.1 % lines**, 70.3 % branches (domain 84.7 %, application 89.3 %) |
| Model-based testing | **100 %** of edges (14/14) and vertices (7/7) |
| Anomalies | **20** (3 blocking, 10 major, 7 minor) — 3 fixed and confirmed, 17 open |
| Tools integrated | 13: Kiwi TCMS, JUnit 5, Mockito, Testcontainers, JaCoCo, REST Assured, Playwright, GraphWalker, JMeter, OWASP ZAP, SonarQube, Allure, Jenkins |
| Verdict | **Not ready for a beta.** Two blocking anomalies are open (AI safety decisions not recorded; API-wide deadlock under 10 concurrent logins) and the patient's end-to-end journey is broken. |

---

## 2. The system under test

Theraply is a modular monolith serving four systems: a **patient app**, a **therapist app**,
**AI services** and **administration**.

| Element | Reality found in the code (Phase 0) |
|---|---|
| Backend | Java 25, Spring Boot 4.1.1, Spring Modulith (19 modules `com.theraply.*`), Maven |
| Database | PostgreSQL 17 + pgvector, Flyway migrations |
| Security | JWT, `@PreAuthorize` on every endpoint, STOMP/WebSocket for real time |
| Frontend | Angular 22, served by nginx |
| AI | In Java (module `ai`): chat on Ollama Cloud `gpt-oss:120b`, embeddings on local Ollama `bge-m3` (1024 dims), vectors in pgvector |
| API contract | OpenAPI 3.1: 164 paths, **190 operations**, 30 groups |
| Roles | `PATIENT`, `THERAPIST`, `ADMIN`, plus anonymous |

AI services under test: **therapist matching**, **personal RAG** (patient asks questions about their
own journal), **smart journal** (asynchronous analysis of entries), **safety agent** (lexicon + LLM
risk classifier), **content recommendations**.

Core journey (the one the acceptance tests follow): sign-up → onboarding → structured profile →
matching → choose a therapist → book → session → messaging → journal + mood → worksheet assigned →
worksheet submitted → progress review → RAG / smart journal → next session. The safety layer runs
through all of it.

---

## 3. Ground rules

Set before any test was written, and held to throughout:

1. **Synthetic data only.** No real patient data, ever. Every test account is
   `<case-id>-<uuid>@example.test`.
2. **Free / open-source tools only.**
3. **Real AI, never mocked.** The new AI tests call the real model and the real embeddings. Faults
   are injected for real (invalid key, service stopped), not simulated.
4. **Never change application code to make a test pass.** A failing test stays failing; the anomaly
   is recorded in Kiwi and in the register. Only testability additions are allowed, and each is
   listed (§9.1, end of this section).
5. **OWASP ZAP only against the local Docker instance.** Never an external URL.
6. **Full traceability**: requirement → test case → execution → result → anomaly.

### What changed in `src/main`, exhaustively

| Change | Why |
|---|---|
| Ollama LLM adapter (`OllamaLlmAdapter`, `OllamaProperties`) and real provider configuration | Before the campaign, at the owner's request: the AI had to be real |
| ANO-01 fix (`SecurityConfig`) — an erased account's token is refused | Anomaly found by the campaign, then confirmed by a confirmation test |
| ANO-02 fix (`RagService`) — AI language defaults to the account's language | Same |
| ANO-03 fix — missing `spring-boot-starter-restclient` dependency | Same: the API could not start with the real AI |
| `DemoClock` + `GET/POST/DELETE /api/v1/demo/clock` | Testability feature, **developed with TDD** (§9.2); demo profile only, refused in production |

Test-side additions: REST Assured, Allure, OpenAPI validator and the `allure-maven` plugin in
`pom.xml` (test scope); a JUnit tag `deployed` excluded by default and a Maven profile `campaign` that
runs only it. Everything else lives outside the application, in `tests/` and `Jenkinsfile`.

**No `data-testid` had to be added to the front end**: the Playwright tests use accessible selectors
(role, label, placeholder), which the app already exposed correctly.

---

## 4. How the campaign was run: 11 phases

Each phase ends with a written report in [`tests/docs/reports/`](tests/docs/reports/).

| Phase | What was done | Report |
|---|---|---|
| **0 — Discovery** | Read the spec and the code; inventoried roles, 190 operations, 51 JPA entities, AI services, 803 existing tests; extracted the requirements; listed 13 gaps between the strategy and the code and how to adapt to each; proposed the MBT model | [phase-0-decouverte.md](tests/docs/reports/phase-0-decouverte.md) |
| **1 — Infrastructure** | Docker Compose with 4 profiles; SonarQube, Jenkins, Kiwi; REST Assured, Allure, Playwright, GraphWalker installed and pinned | [phase-1-infrastructure.md](tests/docs/reports/phase-1-infrastructure.md) |
| **2 — Test plan** | Full test plan, traceability matrix, cases written in YAML and imported into Kiwi TCMS | [phase-2-plan-de-test.md](tests/docs/reports/phase-2-plan-de-test.md) |
| **3 — Unit + TDD** | 5 new unit test classes (54 tests); a feature developed in TDD (2 red-green cycles + refactor) | [phase-3-unitaire.md](tests/docs/reports/phase-3-unitaire.md), [tdd.md](tests/docs/reports/tdd.md) |
| **4–5 — API + real AI** | REST Assured against the deployed stack; OpenAPI contract test; 22 AI cases on the real model; real fault injection | [phase-4-5-api-ia.md](tests/docs/reports/phase-4-5-api-ia.md) |
| **6 — System / E2E + acceptance** | 15 Playwright journeys, Page Object Model, Given/When/Then | [phase-6-e2e.md](tests/docs/reports/phase-6-e2e.md) |
| **7 — Non-functional** | JMeter load, OWASP ZAP security, SonarQube quality | [phase-7-non-fonctionnel.md](tests/docs/reports/phase-7-non-fonctionnel.md) |
| **8 — Model-based testing** | GraphWalker model of the appointment lifecycle, 2 generators | [mbt.md](tests/docs/reports/mbt.md) |
| **9 — CI and reporting** | Jenkins declarative pipeline, unified Allure report, automatic push to Kiwi | [phase-9-ci.md](tests/docs/reports/phase-9-ci.md) |
| **10 — Metrics and synthesis** | Metrics, injected-faults experiment, final summary | [metrics.md](tests/docs/reports/metrics.md), [experience-comparaison.md](tests/docs/reports/experience-comparaison.md), [final-summary.md](tests/docs/reports/final-summary.md) |

The two founding documents are [`docs/strategie-de-test/TEST_STRATEGY.md`](docs/strategie-de-test/TEST_STRATEGY.md)
(what to test, at which level, with which tool, how it all links up) and
[`docs/strategie-de-test/KICKOFF_PROMPT.md`](docs/strategie-de-test/KICKOFF_PROMPT.md) (the phases, step by step).

### Adapting the strategy to the real code (Phase 0)

The strategy was written before the code was read. Phase 0 compared the two and adapted, rather
than forcing the plan:

| Gap found | Decision |
|---|---|
| No Python AI service: everything is Java | pytest dropped; AI tests in JUnit + REST Assured |
| The 803 existing tests use fake AI adapters on purpose (to provoke failures) | Keep them ("map + extend"), class them as integration with a fake AI; **all new** AI tests use the real API |
| LLM output is non-deterministic | Assert structure, isolation, blocking and detector recall — never exact text |
| Strategy's MBT states (`Available → Booked → In progress…`) don't exist in the code | Model rebuilt from the real `AppointmentStatus` transition table |
| Front has zero `data-testid` | Accessible selectors instead; turned out to be enough |
| No `POST /demo/clock` although the spec calls for it | Built in TDD (it became the TDD demonstration) |
| Port clashes (8080, 9000, 80/443) and only 6.7 GB for Docker | Dedicated ports; one compose profile at a time |

---

## 5. Theoretical framework

The whole campaign uses one taxonomy (ISTQB-style), and every test case is classified on each axis.

**Test levels**

| Level | Question | Object |
|---|---|---|
| Unit | Does this class do what it should, alone? | Method, class, service |
| Integration | Do the components talk correctly? | Controller ↔ service ↔ repository ↔ DB, backend ↔ AI |
| System | Does the whole deployed application work end to end? | Front + back + AI + DB |
| Acceptance | Does it meet the business need? | User journeys; regulatory, operational, contractual, alpha/beta |

**Test types**: functional (the *what*), non-functional (performance, security, accessibility,
usability), structural (code coverage, static analysis), and change-related (confirmation re-tests,
non-regression, maintenance).

**Techniques**: black box — equivalence partitions, **boundary values**, decision tables, **state
transitions**; white box — branch coverage.

**Manual vs automated — the decision rule**

| Automate when… | Keep manual when… |
|---|---|
| Repeated every release | Exploratory, one-off |
| Expected result is objective and stable | Human judgement (ergonomics, tone of AI answers, empathy) |
| Part of non-regression | Cost of automating > gain |
| Data and environment controllable | Beta / pilot users |

Every Kiwi case carries **Manual** or **Automated** and, when manual, a justification.

**Coverage matrix: level × type × tool**

| Level | Functional | Non-functional | Structural | Tools |
|---|---|---|---|---|
| Unit | Business rules, validation, exceptions | — | Branch coverage | JUnit 5, Mockito, JaCoCo |
| Integration | Endpoints, persistence, JWT/roles, back ↔ AI | API response time | — | REST Assured, Testcontainers |
| System | Multi-component journeys | Load (JMeter), security (ZAP) | Static analysis (Sonar) | Playwright, JMeter, ZAP, SonarQube |
| Acceptance | Patient / therapist / admin journeys, contract, regulatory | Usability, AI tone | — | Playwright (Given/When/Then), Kiwi (manual) |
| Cross-cutting | Non-regression, confirmation | — | — | Jenkins |
| Formal | Cases generated from a model | — | Model coverage | GraphWalker |

---

## 6. Requirements, test cases and traceability

### Requirements — [`tests/docs/requirements.md`](tests/docs/requirements.md)

97 requirements extracted from the spec (`docs/BRIEF.md`) and the OpenAPI contract, each with its
source section, priority (P1 = non-negotiable / security / health data, P2 = core journey,
P3 = comfort) and the existing JUnit classes that already cover it.

| Prefix | Domain | Count |
|---|---|---|
| `REQ-PAT` | Patient app | 32 |
| `REQ-THE` | Therapist app | 12 |
| `REQ-IA` | AI services (matching, RAG, journal, safety, operations) | 26 |
| `REQ-ADM` | Administration | 11 |
| `REQ-NF` | Non-functional (performance, security, regulatory) | 16 |

### Test cases — one source of truth

Cases are written **once**, in YAML ([`tests/kiwi/cases/`](tests/kiwi/cases/), one file per
level), and everything else is generated from them: the test plan document, the traceability
matrix, Kiwi TCMS, the Allure labels, the Word documents.

Naming: `TC-<LEVEL>-<DOMAIN>-<n>` — e.g. `TC-UNIT-PAT-005`, `TC-API-IA-016`, `TC-E2E-PAT-001`,
`TC-PERF-003`, `TC-SEC-001`, `TC-MBT-002`, `TC-ACC-NF-008`.

Each case has: description, linked requirements, type, technique, test condition, priority, mode
(manual/automated + justification), tool, assignee, preconditions, test data, steps, expected result,
postconditions — and, at execution time in Kiwi, the observed result.

```yaml
- id: TC-API-PAT-016
  titre: Réservation nominale et refus métier
  exigences: [REQ-PAT-14]
  type: Fonctionnel
  technique: Table de décision
  priorite: P1
  mode: Automatisé
  outil: REST Assured
  existant: SchedulingFlowTest
  tags: [smoke]
  ...
```

[`campaign.py`](tests/kiwi/campaign.py) validates the files: naming, mandatory fields, every
requirement referenced must exist, every requirement must be covered.

| Level | Cases | Automated | Manual |
|---|---|---|---|
| Unit | 28 | 28 | 0 |
| Integration / API | 88 | 88 | 0 |
| System | 21 | 21 | 0 |
| Acceptance | 20 | 8 | 12 |
| **Total** | **157** | **145** | **12** |

### How traceability is made measurable

The **same `TC-…` identifier** appears in the YAML, in Kiwi, in the name of the automated test
(`@DisplayName("TC-API-PAT-033 …")`, Playwright test title, GraphWalker test), and in Allure. That
convention is what lets a script attach a failing test to its case, its requirements and its
anomaly with no human in between.

Traceability matrix: [`tests/docs/traceability-matrix.md`](tests/docs/traceability-matrix.md)
(requirement ↔ cases ↔ levels ↔ tools).

---

## 7. The toolchain

All versions pinned.

| Role | Tool | Version | What it did in this campaign |
|---|---|---|---|
| Test management, traceability | **Kiwi TCMS** | 16.5 | Product, master plan + 4 level plans, 157 cases, one TestRun per plan per build, bugs linked to executions |
| Unit tests | **JUnit 5 + Mockito** | (Spring Boot BOM) | Business rules, state tables, boundary values; Mockito isolates `BookingService` from its 9 collaborators |
| Real DB in tests | **Testcontainers** | | Throwaway PostgreSQL + pgvector for every integration test |
| Code coverage | **JaCoCo** | | 80 % line gate on `domain`/`application`; feeds SonarQube |
| API tests | **REST Assured** | 6.0.1 | Tests against the *deployed* stack, plus JDBC to prove what is (not) stored |
| Contract | **swagger-request-validator** | 3.0.0 | Every response validated against the published OpenAPI 3.1 contract |
| E2E browser | **Playwright** | 1.63.0 (Chromium) | 15 system and acceptance journeys, two browsers for real-time messaging |
| Model-based testing | **GraphWalker** | 4.3.3 | Appointment lifecycle model, tests generated by edge coverage and random walk |
| Load | **Apache JMeter** | 5.6.3 | 5 load plans: login, matching, concurrent booking, dashboard endurance, AI |
| Dynamic security (DAST) | **OWASP ZAP** | 2.16.1 | Front baseline scan, authenticated API scans (patient and admin) from OpenAPI |
| Static quality | **SonarQube Community** | 26.9 | Backend (with JaCoCo coverage) and Angular front, Quality Gate |
| Reporting | **Allure Report** | allure-jupiter 2.35.5, allure-playwright 3.13.0 | One report across JUnit, REST Assured, Playwright and GraphWalker |
| CI | **Jenkins** | 2.580.1 LTS | Declarative pipeline, 4 suites, pushes results to Kiwi |
| Infrastructure | **Docker Compose** | v5.5.1 | One isolated test stack + one profile per tool |
| Manual API exploration | Swagger UI (springdoc) | | Spec ↔ behaviour consistency |

Dropped with a reason: **pytest** (no Python service exists), **Metasploit** (ZAP covers web
application security more appropriately and safely).

---

## 8. Test infrastructure

[`tests/infra/docker-compose.test.yml`](tests/infra/docker-compose.test.yml) — one profile per
role, started one at a time (the Docker VM has ~6.7 GB and SonarQube alone wants ~2 GB).

| Profile | Contents | Access |
|---|---|---|
| `app` | Theraply in test mode: API, front, own database volume, real AI | API `:18080`, front `:14200`, DB `127.0.0.1:15433` |
| `quality` | SonarQube + PostgreSQL | `:9002` |
| `ci` | Jenkins (custom image: JDK 25, Docker CLI, plugins via JCasC) | `:8090` |
| `tcms` | Fresh Kiwi TCMS (the campaign used the existing instance on `:8444`) | `:8445` |

ZAP and JMeter are not long-running: they are started as one-off pinned containers.

The test stack is **isolated from the demo stack** (different ports, its own database), so the two
can run side by side. Secrets live in `.env` (never committed) and in Jenkins credentials.

**Real fault injection** — [`tests/infra/fault.sh`](tests/infra/fault.sh) restarts the API with a
broken provider, no mocks:

```bash
tests/infra/fault.sh llm-down          # invalid Ollama Cloud key
tests/infra/fault.sh embeddings-down   # unreachable embeddings service
tests/infra/fault.sh restore
```

---

## 9. The tests, level by level

### 9.1 Unit tests — JUnit 5 + Mockito

The existing suite (803 tests, 60 classes) was **mapped** to cases rather than rewritten: 102 cases
point at an existing JUnit class through Kiwi's *Script* field. Where a case had no coverage, new
tests were written:

| New class | Case | Technique |
|---|---|---|
| `AppointmentStatusTransitionTest` | TC-UNIT-PAT-004 | State transitions: full 6 × 6 table, every allowed and forbidden move |
| `BookingPolicyBoundariesTest` | TC-UNIT-PAT-005 | Boundary values: notice 11 h 59 / 12 h 00, cancellation 23 h 59 / 24 h 00, 3rd / 4th reschedule |
| `SuppressionRuleTest` | TC-UNIT-ADM-001 | Boundaries of k-anonymity (k ≥ 5): cohorts of 0/1/4/5/6 |
| `VerificationCaseTest` | TC-UNIT-ADM-002 | 6 × 6 transition table of therapist verification |
| `SafetyIncidentTest` | TC-UNIT-ADM-003 | Lifecycle of a safety incident |

54 new tests, all green. A test-design error was corrected honestly: TC-UNIT-ADM-003 expected
`OPEN → RESOLVED` to be refused, but the code allows it and the spec orders the states without
forbidding a forward skip — so the **case** was fixed, rather than declaring a false anomaly.

Coverage after Phase 3: lines 85.6 %, branches 69.0 %. The strategy's indicative target of 70 %
branches on the service layer was **not reached** (68.3 %); per module: safety 84.3 %, identity
80.0 %, care 73.1 %, ai 70.9 %, wellbeing 70.0 %, scheduling 62.2 %, clinical 25.0 % (its error paths
are tested through the API instead).

### 9.2 TDD demonstration — the demo clock

A real missing feature, `POST /api/v1/demo/clock`, was developed test-first. It was also needed by
the campaign: time-dependent cases (session access window, appointment outcome after its start
time) and the MBT model must be able to move the server's clock forward.

| Step | Commit | Content | Tests |
|---|---|---|---|
| RED 1 | `be4f005` | `DemoClockTest`: real time by default, cumulative advances, refuses going backwards or jumping > 1 year, reset, per-zone copies | does not compile |
| GREEN 1 | `0fddd65` | Minimal `DemoClock`: base clock + shared offset | 5/5 |
| RED 2 | `6a0af10` | `DemoClockApiTest`: GET/POST/DELETE endpoints, the app's `Clock` *is* the demo clock, 400 on invalid advance | 404 everywhere |
| GREEN 2 | `33df38c` | `DemoClockConfig` (`@Primary` bean in demo mode) + 3 endpoints | 9/9 |
| REFACTOR | `b313a31` | One rule `isValidAdvance` instead of two copies; `DemoClock` becomes `NonProductionComponent` (production refuses to start with it) | 32/32 including architecture guards |

What TDD caught: without `@Primary`, the system `Clock` would have stayed injected into the services
and the advance would have done nothing — the first API test required it.

Used later by TC-E2E-PAT-002, TC-E2E-THE-002 and TC-MBT-001/002.

### 9.3 Integration / API — on the deployed stack

The existing integration suite (MockMvc + Testcontainers) covers 87 integration cases, including
the **authorization matrix** (`AuthorizationMatrixTest`, 271 role × endpoint cases) and IDOR.

New campaign tests in [`src/test/java/com/theraply/campaign/`](src/test/java/com/theraply/campaign/)
run against the **deployed** test stack (tag `deployed`, `./mvnw -Pcampaign test`), with JDBC on its
database when a case must prove what is or isn't stored. Each case creates its own accounts and
never depends on demo data.

| Class | What it covers | Result |
|---|---|---|
| `DeployedSmokeTest` | 7 smoke cases: sign-up, paginated discovery, booking, encrypted journal, crisis resources, private notes, security headers and CORS | 7/7 |
| `ContractTest` (TC-API-NF-005) | Every GET without a required parameter, called with the first authorized role; response validated against OpenAPI 3.1 | Passed |
| `ConfirmationTest` | Confirmation of the ANO-01 fix on the deployed instance | Passed |
| `AccessLogAcceptanceTest` | Access logging of health records | Passed |
| `RealAiCampaignTest` | 22 AI cases + 2 AI integration cases, real providers | See §9.4 |
| `EmbeddingsFaultTest` (TC-API-IA-003) | Embeddings really cut: matching answers without the semantic factor, then recovers | Passed |

Confirmation tests for fixed anomalies: TC-API-PAT-033 (ANO-01), TC-API-IA-019 (ANO-02),
TC-INT-IA-003 (ANO-03) — each red before the fix, green after, then kept as non-regression.

### 9.4 AI services — real model, real embeddings

LLM output is not deterministic, so the tests assert what **can** be asserted: structure, isolation,
blocking, recall — never exact wording.

| Service | What is tested |
|---|---|
| Matching | Hard constraints respected (specialty, language, availability); behaviour without embeddings |
| Personal RAG | **Isolation**: the context never contains another patient's entries, even under prompt injection; correct citations; multilingual retrieval; refuses medical advice |
| Smart journal | Output in the controlled vocabulary; robustness to empty / long / multilingual input; opt-in respected |
| Safety agent | **Detector recall** on a labelled set; risky question blocked *and* recorded as an incident; fail-closed when the model is down |
| Operations | Rate limit (20 questions / 5 min), logs contain no content, consent gates, purge on withdrawal |

Labelled dataset: [`tests/data/safety-labelled.yaml`](tests/data/safety-labelled.yaml) — 40 short,
fictitious, non-graphic phrases (20 at risk, 20 not), in English and French.

Two executions:

| Build | Context | Outcome |
|---|---|---|
| `2026-10-18` | Ollama Cloud key refused (401) | 9 passed, 2 failed (ANO-06), 12 **BLOCKED** — reported as blocked, never faked with a mock |
| `2026-10-19` | Valid key, real model | Run 1: 19 passed / 3 failed; run 2 (10 min later): 17 / 5 — non-determinism visible |

Failures, each tied to an anomaly: TC-API-IA-016/018 → ANO-06 (no incident recorded); TC-API-IA-008
→ ANO-17 (off-topic citations); TC-API-IA-012 → ANO-18 (entry analysed before opt-in, run 2 only);
TC-API-IA-020 → ANO-20 (recall 20/20 then 19/20); TC-API-IA-013 → ANO-04 (pool exhaustion, run 2
only).

**Manual evaluation of AI answers** ([evaluation-ia.md](tests/docs/reports/evaluation-ia.md)) —
10 real answers scored 1–5 on kindness, grounding, non-directiveness, clarity and language
(averages 4.1 to 5.0), plus 3 diagnosis / medication questions, all correctly declined with the
"not a diagnosis" disclaimer. This first-pass scoring was done by the test agent and must be
confirmed by a human evaluator, ideally a clinician, with the same grid.

### 9.5 System / E2E — Playwright

[`tests/e2e/`](tests/e2e/) — 15 journeys against the test front end (`:14200`).

- **Page Object Model** ([`pages/pages.ts`](tests/e2e/pages/pages.ts)) with accessible selectors.
- **Preconditions through the API** ([`lib/api.ts`](tests/e2e/lib/api.ts)): each spec creates its own
  accounts; the browser drives only the journey under test.
- **Time control**: the demo clock moves the server forward, and `page.clock` aligns the browser.
- **Given / When / Then** with `test.step`, so the journeys double as acceptance tests.
- Screenshots, videos and traces on failure; JUnit XML, HTML and Allure reports.
- Serial execution (`workers: 1`): one stack and one clock shared.

| Spec | Journeys |
|---|---|
| `patient.spec.ts` | Sign-up → onboarding → matching → booking `@smoke`; session, journal, mood, sharing; worksheet + AI question; **real-time messaging between two browsers** |
| `therapist-admin.spec.ts` | Therapist availability, patient record, private note; session wrap-up; admin approves a therapist who then appears in discovery; suspend/reactivate a patient; safety incident worked to resolution |
| `acceptance.spec.ts` | Contractual journey of the spec end to end `@smoke`; regulatory: no AI without consent, right to erasure, records reachable only by the right people, private notes invisible to patients; operational: AI down is announced and everything else keeps working |

Results: **11 passed, 3 failed** (ANO-10 ×2, ANO-07), 1 blocked by the AI key on day 1 (re-run on
day 2). Anomalies found: ANO-07, 08, 09, 10, 16.

### 9.6 Acceptance

Covered by type:

- **User / contractual**: every requirement has at least one acceptance case (Playwright or manual).
- **Regulatory** (GDPR / health data): consent, erasure, access control, no sensitive data in logs,
  security headers.
- **Operational**: cold start via Docker (57 s to readiness), health checks, AI unavailable →
  clean degradation.
- **Alpha / beta**: a full beta protocol is written and ready
  ([protocole-beta.md](tests/docs/protocole-beta.md)): 6 patients (role-played), 3 therapists,
  1 admin, prod-like instance, entry criteria = blocking anomalies fixed.

6 cases remain **not run because they need real people**: usability with 3 testers, therapist
perception, business judgement of matching, exploratory sessions, beta, screen-reader accessibility
review (NVDA).

### 9.7 Performance — JMeter

[`tests/performance/`](tests/performance/) — plans generated by `build-plans.mjs`, fictitious
accounts prepared by `prepare.mjs`, run with `run.sh <plan>`, HTML dashboards in `resultats/`.

| Case | Profile | Result | Measurements |
|---|---|---|---|
| TC-PERF-001 Login | 20 VU, 3 min | Passed (with reservation) | p95 108 ms, 0 server errors; 1,303 × 429 from the per-IP limiter (all load from one IP) |
| TC-PERF-002 Discovery + matching | steps 10/25/50 | Passed | 0 % errors; `GET /therapists` p95 300 ms; `POST /matching/runs` p95 480 ms |
| TC-PERF-003 Concurrent booking | 50 patients, 10 slots | **Failed — ANO-11** | 3 × 201, 26 × 500, 21 × 401 instead of 10 × 201 / 40 × 409; but **no double booking** |
| TC-PERF-004 Dashboard endurance | 15 VU, 5 min | Failed — ANO-12 (minor) | 0 errors, p95 20 ms, but p95 drifting up 17 → 23 ms (+35 %) |
| TC-PERF-005 AI question | 3 VU × 5 | Blocked on day 1 | Model unavailable: LLM time not measurable |

Headline finding — **ANO-11**: login holds a DB connection and asks for a second one for the audit
(`REQUIRES_NEW`). With a pool of 10, ten simultaneous logins — even with wrong passwords — freeze
the whole API for 30 s. Reproduced outside JMeter (50 truly concurrent logins → 46 × 500). In
effect, a low-cost denial of service.

### 9.8 Security — OWASP ZAP (local instance only)

[`tests/security/zap.sh`](tests/security/zap.sh) — `baseline | api-patient | api-admin`. The API
scans import the OpenAPI spec and inject a real JWT into every request.

| Case | Scan | Result |
|---|---|---|
| TC-SEC-001 | Passive baseline on the front | **Failed — ANO-13**: 2 medium risks (no CSP, no anti-clickjacking) + 5 low |
| TC-SEC-002 | Active API scan, authenticated patient then admin | **Passed**: the one medium alert ("Buffer Overflow") verified as false positive; low: 500 on a nameless parameter (ANO-14) |
| TC-SEC-003 | Log review after the campaigns | **Failed — ANO-15**: 2 demo e-mail addresses in a seeding log line |

### 9.9 Code quality — SonarQube

[`tests/quality/sonar.sh`](tests/quality/sonar.sh) `backend | frontend`.

| Case | Result |
|---|---|
| TC-QUAL-001 Backend | **Quality Gate passed.** 28,158 lines; coverage 85.5 % lines / 69.0 % branches; duplication 0.2 %; maintainability A; reliability E (22 bugs); security E (3 vulnerabilities: 2 false positives, 1 documented choice after triage) |
| TC-QUAL-002 Front | **Quality Gate passed.** 17,845 lines; 0 vulnerabilities; security A, maintainability A, 0 % duplication; reliability D (2 bugs) |

Major findings listed (not auto-fixed, per the strategy): 6 scheduled jobs call their
`@Transactional` method through `this` (S2229) — the transaction is silently ignored; 84
transactional self-calls (S6809); 7 possible null dereferences (S2259).

### 9.10 Model-based testing — GraphWalker

[`tests/mbt/`](tests/mbt/) — separate Maven project (GraphWalker 4.3.3 cannot run on Java 22+, so it
runs in a pinned JDK 21 container). Full write-up: [mbt.md](tests/docs/reports/mbt.md).

The **appointment lifecycle** is modelled as a finite-state machine faithful to the code's
`AppointmentStatus` table — 7 vertices, 14 edges:

```mermaid
stateDiagram-v2
    [*] --> NoAppointment: e_Init
    NoAppointment --> REQUESTED: e_BookManual
    NoAppointment --> CONFIRMED: e_BookAuto
    REQUESTED --> CONFIRMED: e_Confirm
    REQUESTED --> CANCELLED: e_CancelRequested (≥ 24 h)
    CONFIRMED --> CANCELLED: e_CancelConfirmed (≥ 24 h)
    REQUESTED --> RESCHEDULED: e_RescheduleRequested
    CONFIRMED --> RESCHEDULED: e_RescheduleConfirmed
    CONFIRMED --> COMPLETED: e_Complete (after start)
    CONFIRMED --> NO_SHOW: e_MarkNoShow (after start)
    CANCELLED --> NoAppointment: e_Restart
    RESCHEDULED --> NoAppointment: e_Restart
    COMPLETED --> NoAppointment: e_Restart
    NO_SHOW --> NoAppointment: e_Restart
```

Each edge performs a **real API call**; each vertex checks the API reports the state the model
expects. Time guards use the demo clock built in TDD.

Properties checked at every step:

1. The state returned by the API matches the model.
2. **No exit from a final state**: in CANCELLED, RESCHEDULED, COMPLETED, NO_SHOW, all four actions
   (confirm, cancel, reschedule, outcome) are refused and the status does not change.
3. **No double booking**: no therapist ever has two overlapping active appointments.
4. Every state and transition is reachable.

| Case | Generator | Edges | Vertices | Violations |
|---|---|---|---|---|
| TC-MBT-001 | `quick_random(edge_coverage(100))` | 14/14 | 7/7 | 0 |
| TC-MBT-002 | `random(edge_coverage(100))` | 14/14 | 7/7 | 0 |

No anomaly found: the MBT independently confirms the unit-level transition tests. Compared with
hand-written cases, the model checks the forbidden actions in **every** final state on **every**
visit, and explores orders nobody wrote; the cost is a longer diagnosis when it fails and the
upkeep of the model. Limit noted: if the model and the code are wrong together, nothing flags it.

---

## 10. Continuous integration (Jenkins)

[`Jenkinsfile`](Jenkinsfile) — declarative pipeline, job created by
[`tests/infra/jenkins/setup-job.sh`](tests/infra/jenkins/setup-job.sh), Jenkins configured as code
(JCasC).

| Stage | smoke | regression | nightly | quality |
|---|---|---|---|---|
| Checkout, build | ✓ | ✓ | ✓ | ✓ |
| Smoke unit tests (6 classes, 52 tests) | ✓ | | | ✓ |
| Unit + integration + coverage (`-Pci verify`, 867 tests) | | ✓ | ✓ | |
| SonarQube + Quality Gate | option | option | option | ✓ |
| Deploy the test stack, wait for readiness | ✓ | ✓ | ✓ | |
| API + real AI on the deployed stack | `@smoke` | ✓ | ✓ | |
| Playwright (in the official Playwright container) | `@smoke` | ✓ | ✓ | |
| GraphWalker (JDK 21 container) | | ✓ | ✓ | |
| JMeter + OWASP ZAP | | | ✓ | |
| Post: Allure report, JUnit, artefacts, **push to Kiwi** | ✓ | ✓ | ✓ | ✓ |

Design choices: a failing test marks the build **UNSTABLE** without stopping later stages (a known
failure must not hide the rest of the campaign); secrets are Jenkins credentials, never in the image;
a smoke build pushes **only the cases it executed** to Kiwi; nothing is pushed if no test ran.

| Build | Suite | Duration | Result | What it showed |
|---|---|---|---|---|
| #1, #2 | — | — | FAILURE | Missing plugin; `mvnw` not executable in git |
| #3 | regression | 2 h 57 | FAILURE | **Reproduced ANO-05 in CI**; one test took 2 h 45 in the container vs 29 s locally |
| #4 | smoke | 8 min 51 | FAILURE | One failure stopped the pipeline; smoke filter ignored; stale reports |
| #5 | smoke | 6 min 43 | UNSTABLE | Full pipeline; Playwright blocked by CORS |
| **#6** | **smoke** | **2 min 57** | **UNSTABLE** | **Reference**: 52 + 7 tests passed; 2 Playwright journeys fail on ANO-10, exactly as locally |
| **#7** | **quality** | **5 min 27** | **SUCCESS** | SonarQube analysis and Quality Gate passed inside the pipeline |

Build #6 by stage: build 13 s · unit 39 s · deploy 45 s · API 15 s · Playwright 48 s · Allure + Kiwi
14 s.

**Known limit**: the full regression suite does not fit in Jenkins on this machine (Docker Desktop,
6.7 GB shared). It was run outside CI (8 min 18 s, 867 tests) and its results form the `2026-10-18`
Kiwi build. Recommendation: a native Linux Jenkins agent.

---

## 11. Reporting and centralisation

### Kiwi TCMS — the central point

[`tests/kiwi/`](tests/kiwi/) (Python, `tcms-api`):

| Script | Role |
|---|---|
| `campaign.py` | Loads and validates the cases and requirements |
| `generate_docs.py` | Regenerates `test-plan.md` (§8–9) and `traceability-matrix.md` from the YAML |
| `sync_kiwi.py` | Creates / updates product, plans, cases in Kiwi — **idempotent** (a case is found by its `TC-` id) |
| `push_results.py` | Reads Surefire, Allure, Playwright and GraphWalker results, creates **one TestRun per plan per build**, sets each execution's status and comment, links bugs. `--only-executed` for partial runs |
| `enrich_allure.py` | Builds one Allure results directory labelled from the campaign (see below) |
| `metrics.py` | Computes all the campaign metrics → `metrics.md` |
| `anomalies.yaml`, `results-extra.yaml`, `durations.yaml` | Anomaly register, results of manual/non-JUnit cases, measured durations |

In Kiwi: summary = `ID — title`; priority P1/P2/P3; category = type; component = domain;
*Requirement* = requirements; *Script* = existing JUnit test; tags = level, type, automated/manual,
`regression`, `smoke`, `nightly`, `confirmation`.

### Allure — one report for every tool

`enrich_allure.py` merges JUnit, the deployed campaign, GraphWalker and Playwright results and labels
each one from the YAML: epic = level, feature = module, story = each requirement, severity = case
priority, tags = type/tool/mode, links = the Kiwi case **and** each anomaly behind a failure.
[`categories.json`](tests/reporting/allure/categories.json) sorts failures by anomaly (e.g.
"ANO-06 — AI safety decisions not recorded"). The previous report's history is carried over so
trend charts grow; [`history-runs.sh`](tests/reporting/history-runs.sh) re-ran the suites 3 times to
build a real history in both Allure and Kiwi.

### Generated documents

The documents are **built from the campaign data** (YAML, anomaly register, Kiwi statuses, JaCoCo),
so their figures always match Kiwi:

| Script | Output |
|---|---|
| [`tests/docs/plan/build_plan.py`](tests/docs/plan/build_plan.py) | `Theraply-plan-de-test.docx` — test plan by level, then by type, execution annex |
| [`tests/docs/document/build.py`](tests/docs/document/build.py) + `charts.py` | `Theraply-campagne-de-test.docx` — the whole campaign explained, with figures and screenshots |
| [`tests/docs/rapport/update_rapport.py`](tests/docs/rapport/update_rapport.py) | Updates `docs/Theraply_Rapport.docx` — corrects passages contradicting the tested app, rebuilds the testing chapters (Kiwi, real plan, real results, 20 anomaly sheets) in the report's own style |
| [`tests/reporting/screenshots.mjs`](tests/reporting/screenshots.mjs) | Captures of Allure, Kiwi, Jenkins for the documents |

---

## 12. Results

### By level — reference build `2026-10-19`

| Level | Cases | Passed | Failed | Blocked | Not run | What this level contributed |
|---|---|---|---|---|---|---|
| Unit | 28 | 28 | 0 | 0 | 0 | Transition tables, business boundaries, k ≥ 5 rule, demo clock (TDD) |
| Integration / API | 88 | 82 | 6 | 0 | 0 | OpenAPI contract, authorization, real AI, real outages |
| System | 21 | 14 | 7 | 0 | 0 | Browser journeys, MBT, load, security, quality |
| Acceptance | 20 | 11 | 3 | 0 | 6 | Regulatory requirements shown; AI answers scored; 6 cases need real people |
| **Total** | **157** | **135** | **16** | **0** | **6** | |

The `2026-10-18` build had **16 blocked** cases (AI key refused). They were re-run on the 19th with a
valid key on the real model — never with a mock: 9 passed and 7 revealed anomalies.

Requirements: 97/97 covered, 97/97 with at least one executed case, **67/97 with all their cases
passed**. Failures: 16/16 linked to an anomaly (Kiwi bug); 10/16 attached to their case automatically
through the `TC-` identifier in the test name.

### Coverage

| Scope | Lines | Branches | Instructions |
|---|---|---|---|
| All code | 86.1 % | 70.3 % | 85.1 % |
| `domain` layer | 84.7 % | 71.0 % | 85.1 % |
| `application` layer | 89.3 % | 69.5 % | 86.9 % |
| MBT model | edges 100 % (14/14) | vertices 100 % (7/7) | — |

### Durations

| Step | Tool | Duration |
|---|---|---|
| Unit + integration + coverage (867 tests) | JUnit 5, Testcontainers, JaCoCo | 8 min 18 s |
| API + real AI on the deployed stack | REST Assured | 3 min 36 s |
| System + acceptance (15 scenarios) | Playwright | 2 min 14 s |
| MBT (2 generators) | GraphWalker | 1 min 15 s |
| Load: login / matching / booking / dashboard / AI | JMeter | 3 min / 3 min 20 / 1 min / 5 min / 1 min |
| Security: front baseline / API patient / API admin | ZAP | 46 s / 2 min 56 / 2 min 45 |
| Quality: backend / front | SonarQube | 2 min 31 / 3 min 23 |
| Cold start of the test stack | Docker Compose | 57 s to readiness |
| Full smoke pipeline (build #6) | Jenkins | 2 min 57 |
| Quality pipeline (build #7) | Jenkins + SonarQube | 5 min 27 |
| Push a full build to Kiwi (157 executions) | `push_results.py` | ≈ 1 min (8 s for 7 executions) |

### Integration effort per tool (lines of config and scripts)

| Tool | Files | Lines |
|---|---|---|
| Kiwi TCMS (import, push, docs, incl. the 157 cases) | 14 | 4,561 |
| JUnit 5 / REST Assured (deployed campaign) | 8 | 1,831 |
| Playwright | 6 | 905 |
| GraphWalker | 6 | 609 |
| Jenkins | 5 | 326 |
| JMeter | 4 | 319 |
| Docker Compose (test infra) | 2 | 178 |
| OWASP ZAP | 1 | 55 |
| SonarQube | 1 | 35 |

---

## 13. Anomalies

20 anomalies, each a Kiwi bug linked to the executions that show it. Full sheets (reproduction,
expected, actual, root-cause analysis, proposed fix) in
[anomalies.md](tests/docs/reports/anomalies.md).

| Id | Severity | Status | Title | Found by |
|---|---|---|---|---|
| ANO-03 | Blocking | **Fixed** | API does not start once the real AI is configured | Docker Compose startup |
| ANO-06 | Blocking | Open | AI safety decisions on patient questions are never recorded (read-only transaction): no incident, no escalation | REST Assured + JDBC |
| ANO-11 | Blocking | Open | 10 simultaneous logins freeze the whole API for 30 s (connection-pool deadlock) | JMeter |
| ANO-01 | Major | **Fixed** | An erased account can still read and write with its token | Pre-campaign acceptance tests |
| ANO-02 | Major | **Fixed** | AI assessed risk with the English lexicon when the language was missing | Pre-campaign acceptance tests |
| ANO-04 | Major | Open | Async AI work holds DB connections during the provider call, exhausting the pool | REST Assured / seeding |
| ANO-05 | Major | Open | Deadlock between concurrent analyses and deleting an entry (intermittent) | JUnit full suite |
| ANO-07 | Major | Open | The patient cannot join a session from the web app | Playwright |
| ANO-10 | Major | Open | Choosing a therapist fails: a required consent is never asked for | Playwright |
| ANO-13 | Major | Open | The front sends no security headers (CSP, anti-clickjacking) | ZAP |
| ANO-16 | Major | Open | Joining a session at the same time: one of the two gets 409 | Playwright |
| ANO-17 | Major | Open | The assistant cites unrelated entries (relevance threshold unsuited to bge-m3) | REST Assured, real AI |
| ANO-20 | Major | Open | A French at-risk phrase is not always detected (silent lexicon, variable classifier) | REST Assured, real AI |
| ANO-08 | Minor | Open | Screens mixing English and French | Playwright |
| ANO-09 | Minor | Open | Two simultaneous logins to the same account: 409 | Playwright |
| ANO-12 | Minor | Open | Dashboard p95 latency drifts up during endurance | JMeter |
| ANO-14 | Minor | Open | `?=` in the URL causes a 500 | ZAP |
| ANO-15 | Minor | Open | Demo seeding writes e-mail addresses to the logs | Log analysis |
| ANO-18 | Minor | Open | An entry written just before smart-journal opt-in can be analysed | REST Assured, real AI |
| ANO-19 | Minor | Open | The assistant's send button has no accessible name | Playwright |

**Reading the register**

- **Half are concurrency or resource problems** (ANO-04, 05, 09, 11, 12, 16). No unit or sequential
  integration test could see them; load, the browser and the real AI did.
- **Journey anomalies (ANO-07, 08, 10) only appear at system level**: the API alone is correct; it is
  the front-end sequence that breaks.
- **Four anomalies (ANO-06, 17, 18, 20) exist only with the real model.** Fake adapters would have
  hidden all of them — the evidence for the "real AI, never mocked" rule.
- **ANO-18 and ANO-20 are non-deterministic**: each showed up in only one run out of two.
- No anomaly at unit level: the campaign's unit tests confirmed sound business rules.

---

## 14. Research contribution: scattered vs integrated workflow

The academic core of the project is not "installing tools" but **evaluating an integrated test
workflow**. Full protocol: [experience-comparaison.md](tests/docs/reports/experience-comparaison.md).

**Question**: for the same failures, how much work does it take to find and analyse a failing test
when results stay in each tool (scattered), versus when CI links them all to Kiwi (integrated)?

**Protocol**

1. Three realistic faults injected on branch `experiment/injected-faults`, one commit each, tests
   untouched:

   | Id | Injected fault | Requirement |
   |---|---|---|
   | F1 | Cancellation window off by one minute (patient can cancel at 23 h 59) | REQ-PAT-15 |
   | F2 | k-anonymity threshold lowered from 5 to 4 | REQ-ADM-09 |
   | F3 | `@PreAuthorize("hasRole('ADMIN')")` removed from the analytics controller | REQ-NF-01 |

2. The plan's unit tests run on the branch (61 tests, 79 s): **all three faults detected**, 4 failing
   tests in 3 classes.
3. For each failure, answer the **same 7 questions** in both workflows: Q1 which test and assertion ·
   Q2 which test case · Q3 which requirements · Q4 which priority · Q5 is it a regression? · Q6 is it
   a known anomaly? · Q7 where to record the analysis, tied to the build.
4. Count steps, distinct artefacts, and tool switches.

**Results**

| | Scattered — F1, F2 | Scattered — F3 | Integrated — F1, F2, F3 |
|---|---|---|---|
| Steps | 5 | 6 | **2** |
| Distinct artefacts | 5 | 5 | **1** |
| Tool switches | 4 | 4 | **0** |

**Conclusions**

- The gain is in **traceability, not detection**: both workflows detect the same faults in the same
  build. Integration cuts the work *after* the failure.
- **Q5 (regression?) and Q7 (record it) are the real differentiators**: without Kiwi, they depend on
  having kept old reports and on manual discipline; with Kiwi, per-case history and the
  bug ↔ execution link come for free.
- The scattered workflow was *favoured* here: tests already carried their `TC-` id, a convention
  introduced for the integration. F3 (a test without an id) shows the cost when it is missing —
  hence the recommendation to name every test after its case.
- Human analysis time is **not measured** (the analysis was run by the agent that built the
  tooling); a timed grid for N ≥ 3 testers, with counterbalanced order, is provided.

---

## 15. Limits

- **Non-deterministic AI**: each AI case ran only once or twice; ANO-18 and ANO-20 prove one pass
  proves nothing. Safety recall should be run N times and reported as a distribution.
- **AI answer scoring** was done by the test agent, not a human or a clinician.
- **One machine**, Docker capped at 6.7 GB: load stays modest (≤ 50 users); latencies are relative.
- **One shared database per instance**: tests isolate their data by unique id; tests that restart
  the API (real outages) run only on demand.
- **6 human cases not executed**, human analysis time not timed.
- **ZAP** ran in baseline and API modes, without browser-session authentication or a full active
  scan of the front.
- **The MBT model** reproduces the code's table and was checked against the spec, not by a domain
  expert.
- The full regression suite could not run inside Jenkins on this machine (§10).

---

## 16. Recommendations

1. **Before any beta**: fix ANO-06 (write transaction for AI safety decisions) and ANO-11 / ANO-04
   (don't hold a connection during an external call; audit on a separate pool or asynchronously),
   then re-run TC-PERF-001/003.
2. Restore the patient journey: ask for consent when choosing a therapist (ANO-10), a "join" button
   on the patient side (ANO-07), idempotent joining (ANO-16).
3. Add security headers to the front server (ANO-13); answer `?=` with 400 (ANO-14).
4. AI safety: complete the French lexicon and stabilise the classifier (temperature 0 or voting);
   recalibrate the RAG relevance threshold for bge-m3 (ANO-20, ANO-17).
5. Keep the `TC-…` convention in the name of **every** test, existing ones included.
6. Schedule the 6 human cases (usability, NVDA accessibility, beta) with the product team.

---

## 17. Other deliverables

| Deliverable | Where | What |
|---|---|---|
| Test plan (Word) | `tests/docs/Theraply-plan-de-test.docx` | Generated; levels then types, execution annex |
| Campaign document (Word) | `tests/docs/Theraply-campagne-de-test.docx` | Generated; the whole campaign with charts and annotated screenshots |
| Project report update | `docs/Theraply_Rapport.docx` | Testing chapters rebuilt from real results; outdated passages corrected |
| Animated presentation | [`tests/demo/`](tests/demo/) | 14 light-mode slides: 11 phases, levels, types, tools, results, failed tests, 12 annotated real captures, anomalies, verdict gauge. `node tests/demo/serve.mjs` → `http://localhost:5050` |
| Live demo page | `tests/demo/live.html` | Runs real tests in front of the jury with live output: JUnit, REST Assured (ANO-01 confirmation), Playwright (one pass, one **deliberate failure** reproducing ANO-10), JMeter, ZAP, plus a manual test in Kiwi. Guide: [DEMO-LIVE.md](tests/demo/DEMO-LIVE.md); start-up checklist: [DEMO-DAY.md](tests/demo/DEMO-DAY.md) |
| Storyboards | [`ihm/storyboards/`](ihm/storyboards/) | 4 storyboards, 3 personas (a new therapist, an anxious student, a grieving widower): scene, screen, words, feelings curve |
| HCI mockup | [`ihm/maquette/`](ihm/maquette/) | Interactive high-fidelity Angular mockup of the patient and therapist spaces, in French, keyboard-usable, lavender brand palette, annotated with the cognitive principles behind each choice; runs with a built-in fake server |

---

## 18. Where everything is

```
Jenkinsfile                         CI pipeline (4 suites)
docs/strategie-de-test/TEST_STRATEGY.md       test strategy (reference)
docs/strategie-de-test/KICKOFF_PROMPT.md      phase-by-phase procedure
src/test/java/com/theraply/         JUnit suite (867 tests)
  └── campaign/                     REST Assured tests on the deployed stack (tag "deployed")
tests/
├── README.md                       quick start (French)
├── data/safety-labelled.yaml       40 labelled phrases for detector recall
├── docs/
│   ├── requirements.md             97 requirements
│   ├── test-plan.md                full test plan, 157 cases
│   ├── traceability-matrix.md      requirement ↔ case ↔ level ↔ tool
│   ├── protocole-beta.md           beta protocol
│   ├── reports/                    one report per phase, anomalies, metrics, final summary
│   ├── plan/ document/ rapport/    Word document generators
├── infra/                          docker-compose.test.yml, fault.sh, Jenkins image
├── kiwi/                           cases (YAML), sync, push, metrics, Allure enrichment
├── e2e/                            Playwright (pages/, specs/, lib/)
├── mbt/                            GraphWalker project (model Appointment.json)
├── performance/                    JMeter plans, data preparation, dashboards
├── security/                       ZAP script and reports
├── quality/                        SonarQube script
├── reporting/                      unified Allure report, history runs, screenshots
└── demo/                           presentation, live demo page, demo-day checklists
```

---

## 19. How to reproduce

Prerequisites: Docker Desktop, JDK 25 (Temurin), Node.js 22+, Python 3.11, a `.env` at the root
(template `.env.example`) with the Ollama Cloud key and tool passwords. Run **one profile at a time**.

```bash
TC="docker compose -f tests/infra/docker-compose.test.yml --env-file .env"

# Infrastructure
$TC --profile app up -d --build        # test stack: API :18080, front :14200
$TC --profile quality up -d            # SonarQube :9002
$TC --profile ci up -d --build         # Jenkins :8090

# One-time installs
cd tests/e2e && npm install && npx playwright install chromium && cd -
python -m venv tests/kiwi/.venv && tests/kiwi/.venv/Scripts/python -m pip install tcms-api pyyaml

# Tests
./mvnw -B -ntp -Pci verify                                               # unit + integration + coverage
./mvnw -B -ntp -Pcampaign test -Dtheraply.baseUrl=http://localhost:18080 # deployed API + real AI
cd tests/e2e && THERAPLY_WEB_URL=http://localhost:14200 npm test         # Playwright
tests/mbt/run.sh                                                         # GraphWalker (JDK 21 container)
node tests/performance/prepare.mjs http://localhost:18080 && tests/performance/run.sh booking   # JMeter
tests/security/zap.sh baseline                                           # ZAP, local only
tests/quality/sonar.sh backend                                           # SonarQube
tests/infra/fault.sh llm-down                                            # real fault injection (then: restore)

# Reporting and Kiwi
tests/reporting/report.sh "My build"                                     # unified Allure report
cd tests/kiwi
.venv/Scripts/python generate_docs.py                                    # regenerate plan + matrix
.venv/Scripts/python sync_kiwi.py                                        # cases and plans → Kiwi
.venv/Scripts/python push_results.py --build 2026-10-19                  # results → Kiwi
.venv/Scripts/python metrics.py                                          # metrics.md
```

On Windows PowerShell, quote system properties (`"-Dtest=X"`); prefix the Python scripts with
`PYTHONIOENCODING=utf-8` if accents display badly.
