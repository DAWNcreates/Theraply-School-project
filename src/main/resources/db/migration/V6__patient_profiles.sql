-- Patient profile and resumable onboarding (BRIEF section 5.2).
create table patient_profile (
    user_id                  uuid        primary key,
    age_range                text,
    preferred_gender         text,
    preferred_gender_strength text       not null default 'NONE'
        check (preferred_gender_strength in ('MUST', 'PREFER', 'NONE')),
    language_strength        text        not null default 'NONE'
        check (language_strength in ('MUST', 'PREFER', 'NONE')),
    communication_style      text,
    -- Special-category data (N5): optional, encrypted, excluded from analytics and logs, and used
    -- for matching only when the patient opts in.
    cultural_preferences     text,
    religious_considerations text,
    special_category_opt_in  boolean     not null default false,
    -- Free text the patient writes about their goals; feeds the semantic factor in matching.
    goal_notes               text,
    onboarding_completed_at  timestamptz,
    created_at               timestamptz not null,
    updated_at               timestamptz not null,
    version                  bigint      not null default 0
);

-- Which onboarding steps have been saved, so the flow can resume where it stopped.
create table patient_onboarding_step (
    profile_id   uuid        not null references patient_profile (user_id) on delete cascade,
    step         text        not null,
    completed_at timestamptz not null,
    primary key (profile_id, step)
);

create table patient_profile_concern (
    profile_id uuid not null references patient_profile (user_id) on delete cascade,
    concern    text not null,
    primary key (profile_id, concern)
);

create table patient_profile_goal (
    profile_id uuid not null references patient_profile (user_id) on delete cascade,
    goal       text not null,
    primary key (profile_id, goal)
);

create table patient_profile_approach (
    profile_id uuid not null references patient_profile (user_id) on delete cascade,
    approach   text not null,
    primary key (profile_id, approach)
);

create table patient_profile_format (
    profile_id uuid not null references patient_profile (user_id) on delete cascade,
    format     text not null,
    primary key (profile_id, format)
);

create table patient_profile_language (
    profile_id uuid not null references patient_profile (user_id) on delete cascade,
    language   text not null,
    primary key (profile_id, language)
);

-- An immutable copy of the structured profile at the moment onboarding completed (or was updated).
-- Matching runs against a snapshot so a run stays reproducible even after the profile changes.
create table patient_profile_snapshot (
    id         uuid        primary key,
    patient_id uuid        not null,
    taken_at   timestamptz not null,
    -- JSON of the structured profile. Contains no special-category data unless opted in.
    content    jsonb       not null
);

create index patient_profile_snapshot_patient_idx
    on patient_profile_snapshot (patient_id, taken_at desc);
