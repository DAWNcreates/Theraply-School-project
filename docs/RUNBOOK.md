# Runbook

Operating notes for the Theraply backend. Everything below has been exercised against the demo
stack and the test suite; nothing has been run in a real deployment, because there has never been
one. Statements about production are therefore statements about what the code does on startup, not
about observed behaviour.

## Starting

```bash
docker compose up -d --build            # demo profile, no API keys needed
DB_PORT=5433 docker compose up -d --build   # if 5432 is taken
```

Production starts only when every secret is present and no development component is active.
`ProductionSafetyGuard` refuses to start and names each violation when:

- a fake adapter is still selected (`theraply.integrations.*` must name a real one, or `none`);
- demo seeding is on;
- a development JWT or crypto key is in use;
- the CORS allowlist is empty;
- crisis resources are configured to be served unverified (`theraply.safety.serve-unverified-resources`).

A failed start is the intended outcome in each case. Fix the configuration; do not disable the guard.

## Health and observability

| What | Where |
|---|---|
| Liveness/readiness | `GET /actuator/health` (public), `/actuator/health/**` |
| Metrics | `GET /actuator/metrics` (ADMIN only) |
| Logs | ECS JSON on stdout, one line per event, `correlationId` on every request |

Log lines carry identifiers, never content: no message bodies, journal text, prompts, completions,
email addresses or licence numbers (N7). If you ever see one, that is a bug worth stopping for.

## Scheduled work

| Job | When | What it does |
|---|---|---|
| Licence expiry | nightly | Warns at 30 and 7 days; removes expired therapists from discovery |
| Appointment reminders | every few minutes | Sends 24h and 1h reminders |
| No-show sweep | every few minutes | Closes sessions nobody joined |
| Subscription expiry | nightly | Moves lapsed subscriptions out of ACTIVE |
| Analytics snapshot | 02:20 UTC | Recomputes the last two days and the retention cohorts |

All of them are idempotent: running one twice produces the same state.

## Common operations

**Re-index after an embedding model change.** Vectors from two models are not comparable, so
retrieval filters on the model that produced them and simply finds nothing from the old one. Nothing
breaks, and nothing is silently wrong, but the personal index is empty until this has run.

```bash
GET  /api/v1/admin/ai/index                 # how many excerpts are stale
POST /api/v1/admin/ai/index/reindex?limit=50   # repeat until staleRemaining is 0
```

**A patient asks for their data or for erasure.** They do it themselves: `GET /api/v1/me/export`
and `DELETE /api/v1/me/account`. There is no administrator route, by design — a subject access
request is answered to the subject. Erasure anonymises the account and deletes their writing,
vectors and uploads; it keeps the audit log, invoices, and the therapist's own records, and the
response lists exactly that.

**A safety incident needs working.** `GET /api/v1/admin/safety/incidents` (urgent first) →
`acknowledge` → `review` → `resolve`. The queue holds levels and identifiers only; reading what
someone actually wrote requires a moderation case and a stated reason, and is audited.

**Suspending an account.** Through a moderation case (`/api/v1/admin/moderation/cases/{id}/resolve`
with `SUSPEND`) or directly (`/api/v1/admin/users/{id}/suspend`). Refresh tokens are revoked
immediately; the access token already issued stays valid for up to 15 minutes, which is why sending
a message re-checks that the sender is active. An erased account's access token, by contrast, stops
working on the next request: the token decoder checks for erasure every time.

## Incidents

**The model provider is down.** AI endpoints return 503 and the safety pipeline fails closed: no AI
answers, and an incident is opened per blocked exchange. Human messaging, sessions and everything
else are unaffected — that separation is deliberate (N13) and worth confirming before escalating.

**The database is unreachable.** Everything fails; there is no degraded mode, and no cache serving
stale clinical data, which is the right trade in this product.

**A migration failed.** Flyway is forward-only; there are no down migrations. Fix forward with a new
`V<n+1>__*.sql`. Hibernate runs in `validate` mode, so a schema that does not match the entities
fails at startup rather than at the first query.

**Suspected credential exposure.** Rotate `THERAPLY_JWT_*` (new `kid`; existing access tokens stop
verifying within their 15-minute life), revoke refresh tokens, and rotate
`THERAPLY_CRYPTO_ACTIVE_KEY_ID` — the key id is stored per encrypted value, so old values keep
decrypting with the old key while new ones use the new one.

## Before a real deployment

Not a checklist of nice-to-haves; each of these is a blocker, and each is recorded in
`docs/OPEN_QUESTIONS.md`.

- [ ] Clinical review of the safety protocol, levels, lexicon and escalation policy (#10)
- [ ] Real, verified crisis resources for every country served (#11) — the seeded rows say
      PLACEHOLDER in their own text and production refuses to serve unverified ones
- [ ] Clinical review of the AI prompts and the emotion/theme vocabularies (#14, #22)
- [ ] Legal review of retention, erasure scope and message-body storage (#6, #7, #19)
- [ ] A data-processing agreement for whichever embeddings provider is chosen, or a locally hosted
      model (#23)
- [ ] Minimum age confirmed for each jurisdiction (default 18)
- [ ] Load and penetration testing — neither has been done
