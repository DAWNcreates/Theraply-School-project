# ADR-0004: Authentication and token design

- **Status:** Accepted for the infrastructure built in Phase 0; account flows are detailed in Phase 1.
- **Date:** 2026-09-21

## Decision

- **Stateless API** with `Authorization: Bearer` tokens. No cookies and no server sessions, hence CSRF
  protection is disabled deliberately (documented in `SecurityConfig`); CORS is a strict allowlist and
  a wildcard is rejected at startup.
- **Access token:** RS256 JWT, 15 minutes, header `kid`, claims `iss`, `sub` (user id), `iat`, `exp`,
  `jti`, `role` (`PATIENT|THERAPIST|ADMIN`). Signing keys come from a `JwtKeySource`: an ephemeral
  dev key (a `NonProductionComponent`, blocked in `prod`) or PEM material from the environment.
  Identity always comes from the verified token, through `CurrentUser`, never from bodies or prompts.
- **Verification:** signature, expiry and issuer are checked on every request. Single verification key
  now; rotation later by publishing several keys and selecting by `kid` (planned for Phase 1).
- **Refresh tokens (Phase 1):** opaque random 256-bit values stored only as SHA-256 hashes, one
  `family` per login, rotated on every use. Presenting an already-rotated token revokes the whole
  family (reuse detection). Logout revokes the family.
- **Passwords (Phase 1):** Argon2id through Spring Security's `Argon2PasswordEncoder` (needs
  BouncyCastle; parameters to be tuned on target hardware and recorded), with lockout and backoff after
  repeated failures, and rate limits on auth and OTP endpoints (Bucket4j, verified in Phase 1).
- **Social sign-in:** Google and Apple through an `IdentityTokenVerifier` port; the demo uses a fake.
- **Errors:** 401 responses carry `WWW-Authenticate: Bearer` and an RFC 9457 body; 403 for authenticated
  callers without permission.
- **Authorization (N1):** every controller method must carry `@PreAuthorize` or `@PublicEndpoint`;
  `EndpointRuleCoverageTest` fails the build otherwise. The role x endpoint matrix and IDOR tests start
  in Phase 1.
- **`/actuator/**` beyond health** requires `ADMIN`.

## Alternatives considered

Server sessions (stateful, CSRF surface), HS256 shared secret (every verifier could forge tokens),
PASETO (little ecosystem support in Spring).
