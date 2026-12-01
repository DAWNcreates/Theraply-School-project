-- AI services: the personal knowledge space, smart-journal insights and usage accounting
-- (BRIEF sections 6.0-6.3).
--
-- Two rules shape every table here:
--   * everything is derived from something the patient wrote, so it follows the source's fate:
--     the source is deleted or AI consent is withdrawn, the derived rows go (N3, N4);
--   * free text is encrypted at rest (N5), and what must be aggregated in SQL is stored as
--     controlled-vocabulary codes rather than text, so aggregation never needs the plaintext.
--
-- Private therapist notes are absent by construction: nothing in this schema can hold them, the
-- indexer accepts only the source types below, and AiIsolationTest proves it (N2).

-- One embedded excerpt of one patient-owned source.
create table ai_chunk (
    id                uuid        primary key,
    patient_id        uuid        not null,
    source_type       text        not null
        check (source_type in ('JOURNAL_ENTRY', 'WORKSHEET_SUBMISSION', 'SESSION_SUMMARY',
                               'CHECK_IN', 'GOAL')),
    source_id         uuid        not null,
    chunk_index       int         not null,
    -- Encrypted (N5): an excerpt of a journal entry is a journal entry.
    text              text        not null,
    title             text,
    source_created_at timestamptz not null,
    -- Which model produced the vector, and how long it is. Mixing models in one index returns
    -- nonsense silently, so every query filters on the model it is asking with (section 6.0).
    embedding_model   varchar(100) not null,
    dimension         int         not null,
    embedding         vector      not null,
    created_at        timestamptz not null,
    constraint ai_chunk_source_unique unique (source_type, source_id, chunk_index)
);

-- Retrieval always filters by patient first; that filter is in the SQL, never in a prompt (N11).
create index ai_chunk_patient_idx on ai_chunk (patient_id, embedding_model);
create index ai_chunk_source_idx on ai_chunk (source_type, source_id);

-- TODO(phase-11): an ivfflat/hnsw index needs a fixed dimension, so it belongs with the decision
-- about which embedding model is used in production. Exact search is correct, just slower.

-- The smart-journal analysis of one entry. Opt-in and consent-gated; one row per entry.
create table ai_insight (
    id             uuid        primary key,
    entry_id       uuid        not null unique,
    patient_id     uuid        not null,
    status         text        not null check (status in ('PENDING', 'READY', 'FAILED')),
    model          varchar(100),
    prompt_version varchar(40),
    -- Encrypted (N5). Reflection questions quote the entry back to the patient.
    reflection_prompts text,
    failure_code   varchar(60),
    attempts       int         not null default 0,
    created_at     timestamptz not null,
    updated_at     timestamptz not null
);

create index ai_insight_patient_idx on ai_insight (patient_id, created_at desc);

-- Controlled vocabulary only: codes the platform defined, never free-form labels the model made
-- up. This is what makes the weekly dashboard plain SQL rather than another model call (6.3).
create table ai_insight_emotion (
    insight_id uuid          not null references ai_insight (id) on delete cascade,
    emotion    varchar(40)   not null,
    intensity  numeric(3, 2) not null check (intensity >= 0 and intensity <= 1),
    primary key (insight_id, emotion)
);

create table ai_insight_theme (
    insight_id uuid        not null references ai_insight (id) on delete cascade,
    theme      varchar(40) not null,
    primary key (insight_id, theme)
);

-- Per-patient opt-in for the smart journal. Absent row means off: the feature is never on by
-- default, and AI consent is checked separately at every call (N4, N11).
create table ai_patient_setting (
    patient_id           uuid        primary key,
    smart_journal        boolean     not null default false,
    personal_rag         boolean     not null default true,
    updated_at           timestamptz not null
);

-- Daily accounting, for the per-patient budget cap. Counts only: no prompts, no completions (N7).
create table ai_usage (
    patient_id    uuid        not null,
    usage_date    date        not null,
    purpose       varchar(40) not null,
    calls         int         not null default 0,
    input_tokens  bigint      not null default 0,
    output_tokens bigint      not null default 0,
    primary key (patient_id, usage_date, purpose)
);

-- Published library items, embedded for semantic recommendations. Nothing patient-specific here:
-- this is the same public text the library already serves.
create table ai_content_vector (
    item_id         uuid         primary key,
    embedding_model varchar(100) not null,
    dimension       int          not null,
    embedding       vector       not null,
    updated_at      timestamptz  not null
);
