# ADR-0003: Message body encryption versus in-conversation search

- **Status:** **Accepted — option A** (plaintext bodies, Postgres full-text search). Decided by the
  product owner on 2026-09-21, overruling the provisional recommendation of D below. The
  recommendation section is kept unchanged as the record of what was weighed.
- **Date:** 2026-09-21 (superseded the provisional D the same day)

## Context

N5 requires encryption at rest for journals, notes, worksheet answers and summaries, but leaves
message bodies open because encryption conflicts with server-side search. The spec asks for
in-conversation search (`GET /conversations/{id}/search?q`), the brief suggests Postgres full-text plus
trigram, and messages are among the most sensitive data in the product. Search is scoped to one
conversation, that is, one patient and one therapist.

## Options

| | A. Plaintext + FTS/trigram | B. Encrypted, no search | C. Encrypted + blind index | D. Encrypted + bounded in-app search |
|---|---|---|---|---|
| Plaintext in DB, backups, indexes | Yes | No | No (tokens hashed) | No |
| Substring, fuzzy, accent-insensitive | Yes | No | Exact words only | Yes (Java-side normalisation) |
| Multilingual (en, fr) | Config per language | n/a | Poor (no stemming) | Good |
| Leaks word-frequency patterns | Yes | No | Yes | No |
| Complexity | Low | Lowest | High (key handling, reindex) | Medium |
| Scales to very long conversations | Yes | n/a | Yes | Bounded window |

## Recommendation: D

Encrypt message bodies with the existing `FieldEncryptor` (AES-256-GCM, key id per value). Serve search by
loading and decrypting the messages of **one authorised conversation** inside a configurable window
(for example the latest 5,000 messages or 12 months), then filtering in memory with Unicode
normalisation (case and accent folding). The response states the searched range.

- Conversations are small and private by nature, so the cost is bounded; decryption of short strings is
  cheap and runs on virtual threads. Search is rate-limited (N8) and audited when a non-participant
  (never expected) is denied.
- No plaintext search index exists, so a database or backup leak exposes no message text.
- `pg_trgm` stays installed for other features (for example content and therapist search).

## Consequences of the alternatives

- **A** is simplest but puts every message in plaintext in the database, backups and indexes, which
  contradicts the product's privacy stance; acceptable only with a legal opinion and disk-level
  encryption.
- **B** is the most private but removes a specified feature.
- **C** adds cryptographic complexity for a weaker search than D.

## The decision, and what follows from it

The owner chose **A**. Message bodies are stored as plaintext and searched with Postgres full-text
search (`tsvector`, accent-folded) plus `pg_trgm` for substring and fuzzy matching, as the brief's
section 5.7 describes.

This does **not** trade away a non-negotiable: N5 lists journals, private notes, worksheet answers,
summaries and special-category preferences as the fields requiring encryption at rest, and message
bodies are deliberately not among them. The brief left the choice open precisely because encryption
and server-side search pull against each other.

What the choice does mean, stated plainly so nobody has to rediscover it:

- Message text is readable in the database, in every backup, and in the search index. Anyone with
  database or backup access can read what patients told their therapists.
- The mitigations that made A defensible in the table above are therefore now required rather than
  optional: **disk-level (or tablespace) encryption at rest**, and a **legal opinion** confirming
  this is acceptable for health data in the jurisdictions served. Neither is in place.
  `TODO(legal-review)` — tracked as [OPEN_QUESTIONS #19](../OPEN_QUESTIONS.md).
- Compensating controls that are in place: search is authorised per conversation and per
  participant, rate-limited (N8), and audited; `GlobalExceptionHandler` and the logging rules keep
  bodies out of logs and errors (N7); and administrators have no endpoint that reads message
  bodies outside a moderation case (Phase 9).

Reversing to D later costs one migration plus a re-encryption job, and would lose full-text search.

## Still open for the owner

Whether administrators may ever read messages. The brief says only inside a moderation case, with a
reason; Phase 9 implements that and nothing earlier exposes bodies to an administrator.
