# ADR-0001: Modular monolith on Spring Boot 4 with Spring Modulith

- **Status:** Accepted (Phase 0)
- **Date:** 2026-09-21

## Context

Theraply serves four systems (patient app, therapist app, AI services, administration) from one
backend. The brief fixes Java and Spring Boot and asks for a production-shaped, privacy-first design
that will run on synthetic data for now. The team is small and the domain boundaries are still moving.

## Decision

- **One deployable, one database:** a modular monolith. No microservices, Kafka, Redis or Kubernetes.
- **Versions (verified 2026-09-21 on start.spring.io and Maven Central):** Spring Boot 4.1.1, Java 25
  LTS (Temurin), Spring Modulith 2.1.1 (latest GA; 2.2.0-M1 is a milestone), springdoc 3.1.1,
  PostgreSQL 17 with pgvector (`pgvector/pgvector:pg17`), Flyway managed by the Boot BOM.
- **Package-by-feature** under `com.theraply`: 19 modules (`shared`, `identity`, `patients`,
  `therapists`, `care`, `matching`, `scheduling`, `messaging`, `sessions`, `clinical`, `wellbeing`,
  `workspace`, `content`, `ai`, `safety`, `notifications`, `billing`, `admin`, `audit`). The module
  root package is its public API; sub-packages (`api`, `application`, `domain`, `infra`) are internal.
- **`shared` is an OPEN module** (`ApplicationModule.Type.OPEN`) so every module may use the kernel
  (errors, clock, encryption, i18n, security utilities) without declaring dependencies.
- **Boundaries are tested:** `ModularityTests` runs `ApplicationModules.verify()` and asserts that
  all 19 modules exist. Cross-module interaction happens only through a module's root package or
  domain events.
- **Persistence:** Flyway forward-only migrations, Hibernate `ddl-auto=validate`, Spring Data JPA for
  aggregates, plain SQL (`JdbcClient`) for audit, reporting and vector search.
- **Profiles:** `demo` (default), `dev`, `test`, `prod`. `ProductionSafetyGuard` fails startup under
  `prod` when any bean implements `NonProductionComponent` (fake adapters, dev keys), when demo
  seeding is on, or when any module-contributed `ProductionCheck` reports a violation. Modules add
  their own checks (audit already does; safety adds unverified crisis resources in Phase 9).
- **Time:** all code uses an injected `Clock`; a test scans main sources and fails on direct
  system-clock calls.
- **Errors:** RFC 9457 Problem Details with a stable machine-readable `code`, i18n titles, correlation
  id; rejected values and exception messages are never echoed.
- **Virtual threads** are enabled (`spring.threads.virtual.enabled`); all tests pass with them.

## Consequences

- Boundary violations fail the build early; refactoring a module into a service later stays possible.
- Modulith observability wraps module beans in CGLIB proxies. **Servlet filters must therefore not be
  Spring beans** (a proxied `GenericFilterBean` breaks `init`); register them through
  `FilterRegistrationBean` as `CorrelationIdConfig` does.
- Spring Framework 6+ registers a handler only for `@Controller` types; a bare type-level
  `@RequestMapping` is ignored.
- `iss` is any string, so read it with `getClaimAsString("iss")`, not `Jwt#getIssuer()`.

## Alternatives considered

- Microservices: rejected, operational cost far exceeds the team size and domain maturity.
- Plain layered monolith without Modulith: rejected, boundaries would erode without enforcement.
- Bucket4j and Resilience4j (brief section 2.2): **deferred**. Resilience4j's Boot artifact is still
  named `-spring-boot3`; its compatibility with Boot 4 is unverified. Both are first needed in Phase 1
  (rate limits) and Phase 10 (AI circuit breaker) and will be verified then.
