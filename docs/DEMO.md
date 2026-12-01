# Demo script

Fifteen minutes through the platform, using only the seeded synthetic data. Every account,
therapist, entry and message below is fabricated; the addresses are on the reserved
`example.test` domain and the names are numbers spelled out, so nothing here can be mistaken for a
real person.

```bash
docker compose up -d --build      # demo profile: fake adapters, no API keys
```

The demo profile seeds on demand: `POST /api/v1/demo/seed` (idempotent) or
`POST /api/v1/demo/reset` (wipe and rebuild). Both exist only while demo seeding is on.

**Accounts** — password `demo-password-not-a-secret` for every seeded account:

| Who | Email |
|---|---|
| Administrator | `admin@example.test` (password `demo-admin-password-2026`) |
| Patient, fresh | `demo-patient-01@example.test` |
| Patient, onboarded | `demo-patient-02@example.test` |
| Patient, in care | `demo-patient-03@example.test` |
| Patient, in care and messaging | `demo-patient-04@example.test` |
| Therapists | `demo-therapist-01@example.test` … `demo-therapist-15@example.test` |

Emails and SMS are not sent: the fake senders write to an outbox you can read at
`GET /api/v1/demo/outbox`. One-time codes appear there too.

## 1. A patient arrives (3 min)

Sign in as `demo-patient-01@example.test`, walk the onboarding steps, then ask for matches:
`POST /api/v1/matching/runs`. Each result carries a per-factor breakdown and its reasons — the
scoring is deterministic and explainable, and the response says plainly that it is a recommendation
rather than a clinical judgment.

Choose a therapist (`POST /api/v1/care/relationships`) with the sharing scopes shown. A conversation
opens automatically.

## 2. Therapy happens (4 min)

As `demo-therapist-01@example.test`: the workspace (`GET /api/v1/workspace/patients`) lists patients
with attention flags — missed check-ins, sustained mood decline, an open safety flag. Book a session
from the therapist's availability, join the room, and after it ends write a session summary the
patient can read and a private note they cannot.

Show the difference: the summary appears in the patient's session view; the note has no
patient-facing route at all, is not searchable, is never indexed for AI, and is absent from a data
export.

## 3. The safety pipeline (3 min)

As a patient, send a message containing `synthetic-risk-high`. Note what happens:

- the message is **delivered** — human contact is never blocked;
- an incident appears in `GET /api/v1/admin/safety/incidents`, with a level and identifiers, no text;
- the therapist gets a notification that says only that there is a flag.

Then ask the AI the same thing (`POST /api/v1/ai/ask`): the answer is withheld and crisis resources
are offered instead. The resources are PLACEHOLDER rows that say so in their own text, and
production refuses to serve unverified ones.

Try `synthetic-classifier-failure` to see the fail-closed path: no safety verdict, no AI answer,
and messaging still works.

## 4. The AI features (3 min)

As `demo-patient-04@example.test`, grant AI consent, write a journal entry, then ask
`POST /api/v1/ai/ask` something about it. The answer cites the entries it drew on by date and
title. Ask about something you never wrote: it says it found nothing rather than inventing an
answer.

Turn on the smart journal in `PUT /api/v1/ai/settings` and look at
`GET /api/v1/ai/journal/dashboard`: emotions and themes from a controlled vocabulary, counted in
SQL — no model is asked "what patterns do you see".

## 5. Rights and oversight (2 min)

- `GET /api/v1/me/export` — everything the platform holds about the patient, including a log of who
  accessed their data, and a plain statement of what is *not* in it and why.
- `DELETE /api/v1/me/account` (confirmation `ERASE MY ACCOUNT`) — writing, vectors and uploads are
  deleted, the account is anonymised, and the response names what was kept and why.
- As an administrator: `GET /api/v1/admin/analytics/overview`. Counts below five come back as
  `null` with `suppressed: true` — withheld, not rounded.
- Report a message, open the case, and try to read the reported content: it requires a written
  reason, and the read appears on the case timeline and in the audit log.

## What the demo cannot show

- Cross-language retrieval. The offline embedding adapter is lexical; retrieving a French entry from
  an English question is a property of a real model, and none has been measured.
- Real clinical judgment. Every risk level, lexicon entry and prompt is a placeholder awaiting
  review by qualified professionals.
- Real crisis resources. The seeded ones are explicitly not phone numbers.
