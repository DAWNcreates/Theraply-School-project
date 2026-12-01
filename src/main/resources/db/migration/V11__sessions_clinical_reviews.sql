-- Live sessions, private therapist notes and reviews (BRIEF sections 5.8, 5.9, 5.3).

-- One session per appointment. Media never passes through this backend: `room_ref` is an opaque
-- handle from the video provider and nothing here records or transcribes anything (section 5.8).
create table therapy_session (
    id               uuid        primary key,
    appointment_id   uuid        not null unique,
    patient_id       uuid        not null,
    therapist_id     uuid        not null,
    mode             text        not null check (mode in ('VIDEO', 'AUDIO', 'TEXT')),
    status           text        not null
        check (status in ('SCHEDULED', 'WAITING', 'IN_PROGRESS', 'COMPLETED', 'MISSED',
                          'CANCELLED', 'TECH_FAILURE')),
    room_ref         text,
    scheduled_start  timestamptz not null,
    scheduled_end    timestamptz not null,
    started_at       timestamptz,
    ended_at         timestamptz,
    duration_seconds int,
    created_at       timestamptz not null,
    updated_at       timestamptz not null,
    version          bigint      not null default 0
);

create index therapy_session_patient_idx on therapy_session (patient_id, scheduled_start desc);
create index therapy_session_therapist_idx on therapy_session (therapist_id, scheduled_start desc);
-- The no-show sweep looks for sessions nobody joined.
create index therapy_session_open_idx on therapy_session (scheduled_start)
    where status in ('SCHEDULED', 'WAITING', 'IN_PROGRESS');

-- Who joined, who left, and how the connection held up. Operational telemetry only: no content.
create table session_event (
    id         uuid        primary key,
    session_id uuid        not null references therapy_session (id) on delete cascade,
    user_id    uuid        not null,
    kind       text        not null
        check (kind in ('JOINED', 'LEFT', 'CONNECTION_QUALITY', 'ENDED_BY_THERAPIST')),
    -- Only for CONNECTION_QUALITY.
    quality    text check (quality in ('GOOD', 'FAIR', 'POOR')),
    occurred_at timestamptz not null
);

create index session_event_session_idx on session_event (session_id, occurred_at);

-- What the therapist chooses to share with the patient about the session. Encrypted (N5), and
-- deliberately a different table from private_note so the two can never be confused in a query.
create table session_summary (
    session_id   uuid        primary key references therapy_session (id) on delete cascade,
    patient_id   uuid        not null,
    therapist_id uuid        not null,
    content      text        not null,
    created_at   timestamptz not null,
    updated_at   timestamptz not null,
    version      bigint      not null default 0
);

-- The therapist's post-session checklist (section 5.8). Tracks progress only, never content.
create table session_wrap_up (
    session_id            uuid        primary key references therapy_session (id) on delete cascade,
    therapist_id          uuid        not null,
    summary_written       boolean     not null default false,
    private_note_written  boolean     not null default false,
    goals_reviewed        boolean     not null default false,
    worksheet_assigned    boolean     not null default false,
    next_appointment_set  boolean     not null default false,
    completed_at          timestamptz,
    created_at            timestamptz not null,
    updated_at            timestamptz not null,
    version               bigint      not null default 0
);

-- Sessions still needing wrap-up surface on the therapist dashboard.
create index session_wrap_up_outstanding_idx on session_wrap_up (therapist_id)
    where completed_at is null;

-- N2. The therapist's own notes: only the author may read them, they are never joined into a
-- patient-facing query, never exported, never indexed for RAG, never counted in analytics.
-- The content is encrypted at rest (N5) and every read is audited (N6).
--
-- This table has no foreign key to the patient and no patient-facing view by design: there is
-- nothing for a patient-facing query to join to by accident.
create table private_note (
    id           uuid        primary key,
    therapist_id uuid        not null,
    patient_id   uuid        not null,
    session_id   uuid        references therapy_session (id) on delete set null,
    content      text        not null,
    revision     int         not null default 1 check (revision > 0),
    created_at   timestamptz not null,
    updated_at   timestamptz not null,
    version      bigint      not null default 0
);

-- Notes are always fetched by (author, patient): the author is part of every lookup, not a filter
-- applied afterwards that could be forgotten.
create index private_note_author_patient_idx
    on private_note (therapist_id, patient_id, created_at desc);
create index private_note_session_idx on private_note (session_id);

-- Edits append rather than overwrite, so the clinical record keeps its history (section 5.9).
create table private_note_revision (
    id         uuid        primary key,
    note_id    uuid        not null references private_note (id) on delete cascade,
    revision   int         not null check (revision > 0),
    content    text        not null,
    created_at timestamptz not null,
    unique (note_id, revision)
);

-- Reviews (section 5.3). One per patient per therapist, editable, and moderatable.
create table therapist_review (
    id           uuid        primary key,
    patient_id   uuid        not null,
    therapist_id uuid        not null,
    rating       int         not null check (rating between 1 and 5),
    comment      text,
    status       text        not null check (status in ('PUBLISHED', 'HIDDEN')),
    -- Why a moderator hid it. Internal, never shown to the patient or the therapist.
    hidden_reason text,
    created_at   timestamptz not null,
    updated_at   timestamptz not null,
    version      bigint      not null default 0,
    unique (patient_id, therapist_id)
);

create index therapist_review_therapist_idx
    on therapist_review (therapist_id, status, created_at desc);
