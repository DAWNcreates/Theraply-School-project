# Theraply — backend

Backend API for a digital mental-health platform: patient app, therapist app, AI services and
administration, as one modular monolith (Spring Boot 4.1.1, Java 25, PostgreSQL 17 + pgvector).

The engineering brief is `docs/BRIEF.md`; decisions are in `docs/adr/`; status is in
`docs/PROGRESS.md`. **This runs on synthetic demo data only — no real patient data, no real
third-party credentials.**

## What is in this folder

| Folder | What it is |
|---|---|
| `src/`, `pom.xml`, `mvnw`, `Dockerfile` | The backend (Spring Boot) |
| `frontend/` | The Angular web app of the platform |
| `ihm/` | The HCI work: interactive mockup, task analysis graph, storyboards, and the portal that opens them together (see `ihm/README.md`) |
| `tests/` | The test campaign: plan, Kiwi TCMS, Playwright, JMeter, ZAP, GraphWalker, reports (see `README-TESTING.md`) |
| `docs/` | Brief, ADRs, progress, project report, test strategy (`docs/strategie-de-test/`) |

## Run the demo

Needs Docker. No API keys: the `demo` profile uses fake adapters for every integration.

```bash
docker compose up -d --build
# If host port 5432 is busy:  DB_PORT=5433 docker compose up -d --build
```

- API: <http://localhost:8080/api/v1>
- OpenAPI: <http://localhost:8080/v3/api-docs> · Swagger UI: <http://localhost:8080/swagger-ui.html>
- Health: <http://localhost:8080/actuator/health>

Stop with `docker compose down` (add `-v` to drop the database volume).

## Build and test

Java 25 (Temurin) and a running Docker daemon (Testcontainers) are required.

```bash
./mvnw -B -ntp -Pci verify   # warnings-as-errors, tests, Spotless check, coverage gate
./mvnw -B -ntp test          # tests only
./mvnw spotless:apply        # fix formatting
```

On Windows PowerShell, quote system properties: `"-Dtest=FoundationTest"`.

## Real AI providers in the demo stack

The demo's AI calls real APIs, never a mock: chat on Ollama Cloud (`gpt-oss:120b`) and embeddings
on the host's own Ollama (`bge-m3`; run `ollama pull bge-m3` once). Put an Ollama Cloud key
(ollama.com/settings/keys) in `.env` (template: `.env.example`), then `docker compose up -d --build`.
Without the key the API refuses to start. If entries were indexed before the switch, reindex from
the admin AI page so they get real vectors.

## Profiles

| Profile | Purpose |
|---|---|
| `demo` (default) | Fake adapters, seed data, relaxed limits. Runs offline. |
| `dev` | Like demo, without seeding. |
| `test` | Used by the test suite. |
| `prod` | Everything from the environment. Startup **fails** if a fake adapter or dev key is active, if demo seeding is on, or if crisis resources are unverified (`ProductionSafetyGuard`). |

### Production environment variables

`DB_URL`, `DB_USER`, `DB_PASSWORD`, `THERAPLY_CRYPTO_ACTIVE_KEY_ID`, `THERAPLY_CRYPTO_KEYS_<ID>`
(Base64, 32 bytes), `THERAPLY_JWT_KEY_ID`, `THERAPLY_JWT_PRIVATE_KEY_PEM`,
`THERAPLY_JWT_PUBLIC_KEY_PEM`, `THERAPLY_CORS_ALLOWED_ORIGINS`, `THERAPLY_AUDIT_IP_HASH_SALT`.
Secrets come only from the environment; none are committed.

## Demo accounts

Demo profile only. Password `demo-password-not-a-secret` for seeded accounts; the administrator is
`admin@example.test` / `demo-admin-password-2026`. Seed or reset with `POST /api/v1/demo/seed` and
`POST /api/v1/demo/reset`; read what the fake senders "sent" at `GET /api/v1/demo/outbox`.

A guided walkthrough is in `docs/DEMO.md`. Operations are in `docs/RUNBOOK.md`; the security
position, including what has **not** been done, is in `docs/SECURITY_REVIEW.md`.

## Safety notice

The safety layer, its lexicon, its prompts and all crisis resources are **placeholders** pending
review by qualified mental-health professionals (`docs/OPEN_QUESTIONS.md`). The system never
diagnoses, never presents itself as a therapist, and always discloses that it is automated. Do not
deploy it for real users before that review.
