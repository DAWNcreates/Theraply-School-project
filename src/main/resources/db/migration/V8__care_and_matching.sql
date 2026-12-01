-- Care relationships, sharing scopes, matching runs and therapist change requests
-- (BRIEF sections 5.4, 5.5, 6.1).

-- The link between a patient and the therapist treating them. Everything a therapist may see about
-- a patient hangs off an ACTIVE row here, so ending the relationship revokes access at once.
create table care_relationship (
    id              uuid        primary key,
    patient_id      uuid        not null,
    therapist_id    uuid        not null,
    status          text        not null check (status in ('ACTIVE', 'ENDED')),
    started_at      timestamptz not null,
    ended_at        timestamptz,
    -- Who ended it: the patient, the therapist, or an administrator.
    ended_by        uuid,
    -- A stable code, never free text: the patient's own reason is private and lives on the
    -- change request, encrypted.
    end_reason_code text,
    created_at      timestamptz not null,
    updated_at      timestamptz not null,
    version         bigint      not null default 0
);

-- One ACTIVE therapist per patient (section 5.4; revisit via ADR). Enforced by the database so two
-- concurrent requests cannot both succeed.
create unique index care_relationship_one_active_per_patient
    on care_relationship (patient_id) where status = 'ACTIVE';
create index care_relationship_therapist_idx on care_relationship (therapist_id, status);
create index care_relationship_patient_idx on care_relationship (patient_id, started_at desc);

-- What the patient agreed to share with this therapist. Journal sharing is per entry (section
-- 5.10) and deliberately not a scope. A row with granted = false is an explicit refusal, which is
-- not the same as a scope that was never offered.
create table care_sharing_scope (
    relationship_id uuid    not null references care_relationship (id) on delete cascade,
    scope           text    not null
        check (scope in ('INTAKE', 'MOOD', 'GOALS', 'WORKSHEETS', 'SESSION_SUMMARIES')),
    granted         boolean not null,
    primary key (relationship_id, scope)
);

-- One execution of the matching algorithm, kept so a recommendation can be reproduced later
-- (section 6.1 step 5). The snapshot and the weights are stored with it: changing either must not
-- change what an old run said.
create table match_run (
    id                uuid        primary key,
    patient_id        uuid        not null,
    algorithm_version text        not null,
    -- The structured profile the run consumed, including any request overrides that were applied.
    snapshot          jsonb       not null,
    -- The weights in force at the time, so a later configuration change is visible.
    weights           jsonb       not null,
    created_at        timestamptz not null
);

create index match_run_patient_idx on match_run (patient_id, created_at desc);

create table match_result (
    id            uuid          primary key,
    run_id        uuid          not null references match_run (id) on delete cascade,
    therapist_id  uuid          not null,
    -- 1 is the best match. "rank" is a window-function name, hence the longer column name.
    rank_position int           not null check (rank_position > 0),
    score         numeric(8, 5) not null,
    -- Per-factor breakdown: {"CONCERNS": {"weight": 0.3, "score": 1.0}, ...}. Explainability is a
    -- requirement, not a nicety (section 6.1 step 4).
    factors       jsonb         not null,
    -- Message codes for the user-facing "why this match" lines; resolved per language at read time.
    reasons       jsonb         not null,
    unique (run_id, therapist_id),
    unique (run_id, rank_position)
);

create index match_result_run_idx on match_result (run_id, rank_position);

-- A patient asking to move to a different therapist (section 5.5).
create table therapist_change_request (
    id                      uuid        primary key,
    patient_id              uuid        not null,
    current_relationship_id uuid        references care_relationship (id),
    -- Patient-private and encrypted (N5): never shown to any therapist, present or future.
    reason                  text,
    status                  text        not null
        check (status in ('OPEN', 'RESOLVED', 'CANCELLED')),
    match_run_id            uuid        references match_run (id),
    new_relationship_id     uuid        references care_relationship (id),
    created_at              timestamptz not null,
    resolved_at             timestamptz,
    version                 bigint      not null default 0
);

-- A patient works through one change at a time.
create unique index therapist_change_request_one_open_per_patient
    on therapist_change_request (patient_id) where status = 'OPEN';
create index therapist_change_request_patient_idx
    on therapist_change_request (patient_id, created_at desc);
