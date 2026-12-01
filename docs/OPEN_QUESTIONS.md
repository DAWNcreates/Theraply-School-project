# Open questions

Items needing a human decision. `TODO(clinical-review)` and `TODO(legal-review)` in code point here.

## Needs the product owner

| # | Question | Default in force | Raised |
|---|---|---|---|
| 1 | ~~ADR-0003: encrypt message bodies or keep plaintext with Postgres FTS?~~ **Decided 2026-09-21: option A, plaintext + FTS.** See #19 for what that now requires. | A (decided) | Phase 0 |
| 2 | Supported languages are en + fr. Arabic was dropped in Phase 0 — confirm it stays out (it affects the safety lexicon and embeddings choice). | en, fr | Phase 0 |
| 3 | Is there a GitHub (or other) repository? CI workflow is written but nothing runs it; there is no version control at all yet. | none | Phase 0 |

## Needs legal review

| # | Question | Default in force | Raised |
|---|---|---|---|
| 4 | Minimum age (N10). 18 assumed, configurable. Jurisdiction and parental-consent rules unknown. | 18 | Phase 0 |
| 5 | Sending patient text (journals) to a third-party embeddings provider — data processing agreement, cross-border transfer, or must embeddings stay self-hosted? (ADR-0002) | undecided | Phase 0 |
| 6 | Retention and transfer of private therapist notes when a care relationship ends. Brief's default: stays with the authoring therapist, invisible to the next one. | brief default | Phase 0 |
| 7 | Data-subject rights (export, erasure) — scope, deadlines, what may be retained for legal reasons. Phase 11. | brief default | Phase 0 |
| 8 | Medication tracking (wellbeing) is behind a feature flag, off. Is it permissible at all? | off | Phase 0 |
| 9 | Audit-log retention period, and who may read it. | unlimited | Phase 0 |

| 19 | ADR-0003 chose plaintext message bodies (option A), so message text is readable in the database, in backups and in the search index. That was judged acceptable in the ADR **only** alongside disk-level encryption at rest and a legal opinion for health data in the jurisdictions served. Neither exists yet. `TODO(legal-review)` | neither in place | Phase 5 |
| 20 | Billing baseline: every account currently gets MESSAGING, SESSIONS and SELF_CARE with no plan at all, and paid plans add AI and premium content. That is a placeholder for an undecided business model. What should require payment, and should an expired payment ever stop a patient messaging their therapist? | human contact free; extras paid | Phase 8 |

## Needs clinical review

| # | Question | Default in force | Raised |
|---|---|---|---|
| 10 | The whole safety protocol (§6.4): risk levels, the multilingual lexicon, the classifier prompt, and the escalation policy per level. Must be designed with qualified professionals before any real use. | placeholder | Phase 0 |
| 11 | Crisis resources are seeded as PLACEHOLDER only. Real hotline numbers must be supplied and verified by a professional; `prod` refuses unverified rows. | placeholder | Phase 0 |
| 12 | Whether clinical review needs its own role rather than `ADMIN` (ADR-0005), and who qualifies. | ADMIN | Phase 0 |
| 13 | "Patients requiring attention" rules (workspace): thresholds for missed check-ins, sustained mood decline, no contact. Rule-based, never AI-inferred. | config defaults | Phase 0 |
| 14 | Controlled vocabularies for Smart Journal emotions and themes, so the AI cannot emit diagnostic labels. | placeholder | Phase 0 |

## Needs a product decision (raised in Phase 3)

| # | Question | Default in force | Raised |
|---|---|---|---|
| 15 | Section 6.1 asks matching to score "communication-style/cultural fit". Patients state a communication style but section 5.3 gives therapists no equivalent field, so only cultural fit is scored (ADR-0006). Should the therapist profile gain a communication style, or should the factor stay cultural-only? | cultural fit only | Phase 3 |
| 16 | The matching weights in `application.yml` are a plausible starting point, not a tuned set, and two of the seven (availability, semantic) do nothing until Phases 4 and 10. Who decides the real weights, and against what evidence? | see application.yml | Phase 3 |
| 17 | One ACTIVE therapist per patient is enforced by a database index (section 5.4's default). Confirm this is right before anything depends on it — couples therapy, a patient seeing a specialist alongside a primary therapist, or supervised handover would all need more than one. | one | Phase 3 |
| 18 | Ending a care relationship keeps the patient's data with the patient and the therapist's notes with the therapist. Should a patient be able to *revoke* what a therapist already read, or is the retention question (#6) the only one that matters? | no retro-revocation | Phase 3 |

## Needs a decision (raised in Phases 9 and 10)

| # | Question | Default in force | Raised |
|---|---|---|---|
| 21 | A journal entry that trips the safety pipeline opens an incident for the review queue but does **not** notify the patient's therapist, because a journal is private until shared (N3) and a notification would disclose that they wrote something worrying. The opposite choice — telling the therapist — is defensible too. Clinicians and the owner must decide, and the answer belongs in the consent text either way. `theraply.safety.notify-therapist-for-journal` switches it. | do not notify | Phase 9 |
| 22 | The AI prompts put words in front of people: what the RAG assistant refuses to say and how it declines, and whether labelling someone's feelings at all (Smart Journal) is appropriate. The vocabularies themselves are #14. No mental-health professional has reviewed any of it. `TODO(clinical-review)` | placeholder prompts, versioned | Phase 10 |
| 23 | Journal text is sent to whichever embeddings provider is configured. A locally hosted model keeps it inside our infrastructure; a hosted one needs a data-processing agreement and a cross-border review. ADR-0002 raised this; Phase 10 implemented the port without choosing. `TODO(legal-review)` | no provider configured | Phase 10 |

