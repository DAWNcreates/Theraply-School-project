# Backlog

Ideas deliberately out of the current phase. Nothing here is committed work.

## Deferred from Phase 0

- **JWT key rotation with multiple verification keys** — one `kid` today; publish a key set and select
  by `kid` when rotation is needed (Phase 1 or later).
- **Bucket4j rate limiting** — first needed for auth and OTP in Phase 1.
- **Resilience4j** — first needed for the AI circuit breaker in Phase 10. Its Boot artifact is still
  named `-spring-boot3`; verify Boot 4 compatibility then (see ADR-0001).
- **ShedLock** for scheduled jobs — needed only when more than one instance runs.
- **MinIO in compose** — optional per the brief; local disk storage suffices until Phase 5 attachments.
- **Dependency and container scanning in CI** — Phase 11 per the brief.
- **`Redacted<T>` adoption** — the wrapper exists; apply it where sensitive values flow near logs.
- **Audit read API for admins** — the write path and trigger exist; the filtered read endpoint comes
  with the admin module (Phase 11 analytics or earlier if needed).

## Product ideas noticed while reading the brief

- Group therapy is mentioned once in the source spec and never defined — Appendix A puts it out of
  scope. Do not design it until specified.
- Therapist-to-therapist referral or handover (the brief only covers patient-initiated switching).
- Patient-facing audit view ("who accessed my data"), a natural companion to N6 and N12.
