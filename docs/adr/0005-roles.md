# ADR-0005: Roles

- **Status:** Accepted (revisit in Phase 9)
- **Date:** 2026-09-21

## Decision

Keep exactly three roles for now: `PATIENT`, `THERAPIST`, `ADMIN` (enum `Role`). Do **not** add `SUPPORT`
or `CLINICAL_REVIEWER`.

## Reasoning

Only the safety escalation flow (section 6.4) hints at another actor: incidents go to "the clinical-review
queue". Until that flow exists (Phase 9) an `ADMIN` can acknowledge and resolve incidents, and the brief
requires that admins cannot read message bodies, journals or notes outside a moderation case in any
case. Adding roles earlier would create permissions nobody can yet define.

## Revisit trigger

At the start of Phase 9, decide whether clinical review must be performed by people who must not hold
full `ADMIN` rights. If so, introduce `CLINICAL_REVIEWER` (least privilege: safety incidents and their
context only) and, if support work needs it, `SUPPORT` (user lookup, no sensitive content). Amend this
ADR and extend the authorization matrix at that point. Who qualifies as a clinical reviewer, and the
escalation protocol itself, is `TODO(clinical-review)`.
