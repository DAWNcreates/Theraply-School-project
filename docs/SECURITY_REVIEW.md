# Security review checklist

What is in place, what enforces it, and — the part worth reading — what is not.

## Enforced by a test that fails the build

| Control | Enforced by |
|---|---|
| Every endpoint has an authorization rule or an explicit `@PublicEndpoint` (N1) | `EndpointRuleCoverageTest` |
| Every endpoint's roles are what they claim, for every role (N1) | `AuthorizationMatrixTest`, ~270 cases |
| Sensitive types never print their contents (N7) | `SensitiveToStringGuardTest` |
| No wall-clock reads outside the injected `Clock` | `ClockDisciplineTest` |
| Error codes exist in both languages | `MessagesCompletenessTest` |
| Module boundaries and the absence of cycles | `ModularityTests` |
| Production refuses to start with a fake adapter, dev key, demo seeding, empty CORS allowlist or unverified crisis resources | `ProductionSafetyGuardStartupTest` (boots the real app under `prod`) |
| Private notes are unreachable outside `clinical` — not patient-visible, searchable, indexed or exported (N2) | `PrivateNoteIsolationTest`, `AiIsolationTest`, `PrivacyRightsTest` |
| One patient cannot retrieve another's AI excerpts, including with a forged id (N11) | `AiIsolationTest` |
| Analytics withhold small cohorts (N9) | `AnalyticsSuppressionTest` |
| The audit log cannot be updated or deleted (N6) | database trigger + `AuditLogTest` |

## In place

- **Authentication.** Stateless RS256 resource server with `kid` and issuer validation; refresh
  tokens rotate with family revocation on reuse; Argon2 password hashing; account lockout after
  repeated failures, counted in a separate transaction so it survives the failure that triggered it.
- **Authorization.** Method security on every handler; care scopes checked in the query rather than
  filtered afterwards; STOMP authorization in the channel interceptor, because WebSocket handshakes
  bypass the HTTP filter chain entirely.
- **Data at rest.** AES-256-GCM through JPA converters for journals, private notes, worksheet
  answers, session summaries, AI insight text and special-category preferences; key id stored per
  value so keys can rotate; keys from the environment in production.
- **Transport and browser.** HSTS, `X-Content-Type-Options`, frame-ancestors none, a strict API CSP,
  a CORS allowlist that production will not start without.
- **Input.** Bean validation on every DTO; upload size and MIME allowlist (never a blocklist);
  uploads are not served until a scanner marks them clean, and with no scanner configured they are
  never served.
- **Rate limits.** Per-IP before authentication and per-user after, on auth, OTP, matching, booking,
  messaging, search, uploads, billing, reports, AI and data export.
- **Webhooks.** Only the configured gateway's provider is accepted, the adapter verifies the
  signature over the raw bytes, and replay is settled by the provider's event id. An unverified
  callback gets the same 404 as an unknown provider, so probing teaches nothing.
- **Audit.** Append-only by database trigger; records therapist and administrator reads, exports,
  consent and sharing changes, safety decisions and admin actions; IP addresses are HMAC'd.
- **Logs.** Identifiers only. Prompts, completions, message bodies and journal text never reach a
  log line, and `@Sensitive` types cannot print themselves.

## Not done, and not to be mistaken for done

- **No penetration test, no threat model workshop, no load test.** Nothing here has been attacked by
  anyone who was trying.
- **No secrets manager.** Production reads secrets from environment variables; there is no KMS
  integration, only a `KeyProvider` port shaped to accept one.
- **Argon2 parameters have not been benchmarked** on production-like hardware (`PasswordConfig`).
- **`X-Forwarded-For` is not honoured**, so behind a proxy the per-IP limits see the proxy. Deliberate:
  trusting the header without a trusted-proxy configuration is worse than not reading it.
- **Message bodies are plaintext** (ADR-0003, owner's decision), readable in the database, in backups
  and in the search index. Acceptable only with disk-level encryption and a legal opinion, neither of
  which exists — `docs/OPEN_QUESTIONS.md` #19.
- **No real gateway, model or embeddings provider has ever been called.** Every real adapter is
  written against documented request shapes and carries a `TODO(review)`.
- **Dependency scanning is configured but has never run** — this repository has no remote.
- **Rotation has never been rehearsed**, only designed for.

## If you are reviewing this for real use

Start with `docs/OPEN_QUESTIONS.md`. The blockers are clinical and legal, not technical: an unreviewed
safety protocol and placeholder crisis resources are a bigger risk to a patient than anything on the
list above.
