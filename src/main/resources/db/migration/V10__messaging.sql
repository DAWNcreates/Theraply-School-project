-- Conversations, messages and attachments (BRIEF section 5.7), with in-conversation full-text
-- search. Message bodies are stored as plaintext: ADR-0003, option A, decided by the product owner.
-- That decision carries obligations recorded in the ADR and in OPEN_QUESTIONS #19
-- (TODO(legal-review)): disk-level encryption at rest, and a legal opinion for health data.

-- Accent folding for search. `unaccent(text)` is only STABLE, so it cannot be used in a generated
-- column; the two-argument form with an explicit dictionary is immutable, which is what this
-- wrapper exposes. This is the approach the PostgreSQL documentation gives for indexing unaccented
-- text.
create extension if not exists unaccent;

create or replace function theraply_unaccent(text)
    returns text
    language sql
    immutable
    parallel safe
    strict
as $$
    select public.unaccent('public.unaccent'::regdictionary, $1)
$$;

-- One conversation per care relationship (section 5.7). The patient and therapist ids are copied
-- here so authorization never has to join through care for every message read.
create table conversation (
    id                   uuid        primary key,
    care_relationship_id uuid        not null unique,
    patient_id           uuid        not null,
    therapist_id         uuid        not null,
    status               text        not null check (status in ('OPEN', 'READ_ONLY')),
    -- Maintained on send, so the conversation list can be ordered without touching messages.
    last_message_at      timestamptz,
    created_at           timestamptz not null,
    updated_at           timestamptz not null,
    version              bigint      not null default 0
);

create index conversation_patient_idx on conversation (patient_id, last_message_at desc);
create index conversation_therapist_idx on conversation (therapist_id, last_message_at desc);

create table attachment (
    id               uuid        primary key,
    conversation_id  uuid        not null references conversation (id) on delete cascade,
    uploader_id      uuid        not null,
    -- A reference into the storage port, never the bytes themselves.
    storage_key      text        not null,
    file_name        text,
    mime_type        text        not null,
    size_bytes       bigint      not null check (size_bytes > 0),
    -- Voice messages are audio attachments that know how long they run.
    duration_seconds int,
    scan_status      text        not null default 'PENDING'
        check (scan_status in ('PENDING', 'CLEAN', 'INFECTED', 'FAILED')),
    created_at       timestamptz not null
);

create index attachment_conversation_idx on attachment (conversation_id);

create table message (
    -- Client-generated, which is what makes sending idempotent: a retried send carries the same id
    -- and hits the primary key rather than creating a second message (section 5.7).
    id              uuid        primary key,
    conversation_id uuid        not null references conversation (id) on delete cascade,
    sender_id       uuid        not null,
    type            text        not null check (type in ('TEXT', 'VOICE', 'ATTACHMENT')),
    body            text,
    attachment_id   uuid        references attachment (id) on delete set null,
    sent_at         timestamptz not null,
    read_at         timestamptz,
    -- Accent-folded and language-neutral: 'simple' does not stem, which is the honest choice when
    -- one conversation may mix English and French. Trigram below covers substrings and typos.
    search_vector   tsvector generated always as
        (to_tsvector('simple', theraply_unaccent(coalesce(body, '')))) stored,
    check (type <> 'TEXT' or body is not null),
    check (type = 'TEXT' or attachment_id is not null)
);

-- Cursor pagination orders by (sent_at, id) so the order is total and a page boundary is stable
-- even when two messages share a timestamp.
create index message_cursor_idx on message (conversation_id, sent_at desc, id desc);
create index message_search_idx on message using gin (search_vector);
create index message_body_trgm_idx
    on message using gin (theraply_unaccent(lower(coalesce(body, ''))) gin_trgm_ops);
-- Unread counts per recipient: everything not sent by them and not yet read.
create index message_unread_idx on message (conversation_id, read_at) where read_at is null;

-- Notifications (section 5.13). Payloads carry identifiers and deep links only — never message,
-- journal or note text.
create table notification (
    id            uuid        primary key,
    recipient_id  uuid        not null,
    type          text        not null,
    -- JSON of identifiers and a deep link. A test asserts no free text ever reaches it.
    payload       jsonb       not null,
    status        text        not null
        check (status in ('PENDING', 'SENT', 'FAILED', 'SUPPRESSED')),
    scheduled_for timestamptz not null,
    sent_at       timestamptz,
    read_at       timestamptz,
    -- Set for reminders so the same reminder cannot be scheduled twice (section 5.13).
    dedupe_key    text unique,
    created_at    timestamptz not null,
    version       bigint      not null default 0
);

create index notification_recipient_idx on notification (recipient_id, created_at desc);
create index notification_unread_idx on notification (recipient_id) where read_at is null;
create index notification_due_idx on notification (scheduled_for) where status = 'PENDING';

-- Which channels one notification was actually sent on, and what happened.
create table notification_delivery (
    id              uuid        primary key,
    notification_id uuid        not null references notification (id) on delete cascade,
    channel         text        not null check (channel in ('IN_APP', 'EMAIL', 'SMS', 'PUSH')),
    status          text        not null check (status in ('PENDING', 'SENT', 'FAILED', 'SUPPRESSED')),
    -- A failure code, never a provider message that might echo content.
    failure_code    text,
    attempted_at    timestamptz,
    unique (notification_id, channel)
);
