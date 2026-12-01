-- Journal, check-ins, goals and worksheets (BRIEF section 5.10).
--
-- Everything here belongs to the patient. A therapist sees it only through a care scope, and a
-- journal entry only when the patient shared that specific entry (N3).

-- N3: private by default. There is no "visible to therapist" flag on this table on purpose —
-- visibility lives entirely in journal_share, so the default state of a new entry is private and
-- a forgotten flag cannot expose one.
create table journal_entry (
    id         uuid        primary key,
    patient_id uuid        not null,
    title      text,
    body       text        not null,
    mood       int         check (mood between 1 and 10),
    created_at timestamptz not null,
    updated_at timestamptz not null,
    version    bigint      not null default 0
);

create index journal_entry_patient_idx on journal_entry (patient_id, created_at desc);

create table journal_entry_tag (
    entry_id uuid not null references journal_entry (id) on delete cascade,
    tag      text not null,
    primary key (entry_id, tag)
);

-- One share per entry per therapist, revocable. Revoking deletes the row: there is no "revoked"
-- state to misread as "granted".
create table journal_share (
    entry_id     uuid        not null references journal_entry (id) on delete cascade,
    therapist_id uuid        not null,
    shared_at    timestamptz not null,
    primary key (entry_id, therapist_id)
);

create table check_in (
    id             uuid        primary key,
    patient_id     uuid        not null,
    occurred_at    timestamptz not null,
    mood           int check (mood between 1 and 10),
    anxiety        int check (anxiety between 1 and 10),
    stress         int check (stress between 1 and 10),
    sleep_hours    numeric(4, 2) check (sleep_hours >= 0 and sleep_hours <= 24),
    energy         int check (energy between 1 and 10),
    social_activity int check (social_activity between 1 and 10),
    exercise_minutes int check (exercise_minutes >= 0),
    -- The patient's own words about a personal goal. Encrypted (N5).
    note           text,
    created_at     timestamptz not null
);

create index check_in_patient_idx on check_in (patient_id, occurred_at desc);

-- Goals, activities and logs are one model rather than separate "habits" and "progress" silos
-- (section 5.10).
create table goal (
    id          uuid        primary key,
    patient_id  uuid        not null,
    title       text        not null,
    category    text,
    target_date date,
    status      text        not null
        check (status in ('ACTIVE', 'ACHIEVED', 'PAUSED', 'ABANDONED')),
    created_at  timestamptz not null,
    updated_at  timestamptz not null,
    version     bigint      not null default 0
);

create index goal_patient_idx on goal (patient_id, status);

create table goal_activity (
    id          uuid        primary key,
    goal_id     uuid        not null references goal (id) on delete cascade,
    title       text        not null,
    kind        text        not null check (kind in ('HABIT', 'TASK')),
    -- Null for a one-off task.
    recurrence  text check (recurrence in ('DAILY', 'WEEKLY', 'MONTHLY')),
    target_count int check (target_count > 0),
    created_at  timestamptz not null,
    updated_at  timestamptz not null,
    version     bigint      not null default 0
);

create index goal_activity_goal_idx on goal_activity (goal_id);

create table activity_log (
    id          uuid        primary key,
    activity_id uuid        not null references goal_activity (id) on delete cascade,
    patient_id  uuid        not null,
    occurred_on date        not null,
    completed   boolean     not null default true,
    note        text,
    created_at  timestamptz not null,
    -- One log per activity per day: ticking twice is the same tick.
    unique (activity_id, occurred_on)
);

create index activity_log_patient_idx on activity_log (patient_id, occurred_on desc);

-- A therapist's comment on a goal. Patient-visible by design: this is feedback, not a private note.
create table goal_review (
    id           uuid        primary key,
    goal_id      uuid        not null references goal (id) on delete cascade,
    therapist_id uuid        not null,
    comment      text        not null,
    created_at   timestamptz not null
);

create index goal_review_goal_idx on goal_review (goal_id, created_at desc);

-- Worksheet library. Versioned and translated; field definitions are structured JSON so a template
-- can change shape without a migration.
create table worksheet_template (
    id           uuid        primary key,
    code         text        not null,
    version      int         not null check (version > 0),
    language     varchar(8)  not null,
    title        text        not null,
    description  text,
    -- [{key, label, type, required, options?}, ...]
    fields       jsonb       not null,
    -- Null for library templates; set when a therapist wrote their own.
    author_id    uuid,
    status       text        not null check (status in ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
    created_at   timestamptz not null,
    updated_at   timestamptz not null,
    version_lock bigint      not null default 0,
    unique (code, version, language)
);

create index worksheet_template_lookup_idx on worksheet_template (status, language);

create table worksheet_assignment (
    id           uuid        primary key,
    template_id  uuid        not null references worksheet_template (id),
    patient_id   uuid        not null,
    therapist_id uuid        not null,
    status       text        not null
        check (status in ('ASSIGNED', 'IN_PROGRESS', 'SUBMITTED', 'REVIEWED')),
    due_at       timestamptz,
    assigned_at  timestamptz not null,
    updated_at   timestamptz not null,
    version      bigint      not null default 0
);

create index worksheet_assignment_patient_idx on worksheet_assignment (patient_id, status);
create index worksheet_assignment_therapist_idx on worksheet_assignment (therapist_id, status);
-- The attention rules look for worksheets past their due date.
create index worksheet_assignment_overdue_idx on worksheet_assignment (due_at)
    where status in ('ASSIGNED', 'IN_PROGRESS');

-- The patient's answers. Encrypted (N5): this is clinical content in the patient's own words.
create table worksheet_submission (
    assignment_id uuid        primary key references worksheet_assignment (id) on delete cascade,
    patient_id    uuid        not null,
    -- Encrypted JSON of {fieldKey: answer}.
    answers       text        not null,
    submitted_at  timestamptz not null,
    updated_at    timestamptz not null,
    version       bigint      not null default 0
);

-- A therapist's feedback on a submission. Patient-visible, unlike a private note.
create table worksheet_review (
    assignment_id uuid        primary key references worksheet_assignment (id) on delete cascade,
    therapist_id  uuid        not null,
    comment       text        not null,
    reviewed_at   timestamptz not null
);
