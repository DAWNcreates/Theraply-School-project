-- Therapist profiles, credentials and the admin verification workflow (sections 5.3, 5.16).
create table therapist_profile (
    user_id               uuid        primary key,
    display_name          text        not null,
    photo_ref             text,
    bio                   text,
    license_number        text,
    license_authority     text,
    license_expires_at    date,
    years_experience      int,
    gender                text,
    accepting_new_patients boolean    not null default true,
    max_active_patients   int,
    -- Maintained from published reviews (Phase 6); no rating until then.
    aggregate_rating      numeric(3, 2),
    review_count          int         not null default 0,
    verification_status   text        not null default 'PENDING'
        check (verification_status in
               ('PENDING', 'IN_REVIEW', 'VERIFIED', 'REJECTED', 'EXPIRED', 'SUSPENDED')),
    created_at            timestamptz not null,
    updated_at            timestamptz not null,
    version               bigint      not null default 0
);

-- Discovery lists only verified, accepting therapists.
create index therapist_profile_discovery_idx
    on therapist_profile (verification_status, accepting_new_patients);
create index therapist_profile_licence_expiry_idx
    on therapist_profile (license_expires_at) where verification_status = 'VERIFIED';

create table therapist_profile_specialization (
    profile_id     uuid not null references therapist_profile (user_id) on delete cascade,
    specialization text not null,
    primary key (profile_id, specialization)
);

create table therapist_profile_approach (
    profile_id uuid not null references therapist_profile (user_id) on delete cascade,
    approach   text not null,
    primary key (profile_id, approach)
);

create table therapist_profile_language (
    profile_id uuid not null references therapist_profile (user_id) on delete cascade,
    language   text not null,
    primary key (profile_id, language)
);

create table therapist_profile_population (
    profile_id uuid not null references therapist_profile (user_id) on delete cascade,
    population text not null,
    primary key (profile_id, population)
);

create table therapist_credential (
    id         uuid        primary key,
    profile_id uuid        not null references therapist_profile (user_id) on delete cascade,
    title      text        not null,
    institution text,
    year       int,
    created_at timestamptz not null
);

create index therapist_credential_profile_idx on therapist_credential (profile_id);

-- What the therapist offers: a format, a duration and a price in minor units (never floating point).
create table therapist_session_type (
    id               uuid   primary key,
    profile_id       uuid   not null references therapist_profile (user_id) on delete cascade,
    format           text   not null,
    duration_minutes int    not null check (duration_minutes > 0),
    price_minor      bigint not null check (price_minor >= 0),
    currency         varchar(3) not null,
    unique (profile_id, format, duration_minutes)
);

-- Admin verification of a therapist's licence and credentials.
create table verification_case (
    id                 uuid        primary key,
    therapist_id       uuid        not null,
    status             text        not null
        check (status in ('PENDING', 'IN_REVIEW', 'VERIFIED', 'REJECTED', 'EXPIRED', 'SUSPENDED')),
    license_expires_at date,
    reviewer_id        uuid,
    -- Reviewer notes are internal; never exposed to the therapist or to patients.
    notes              text,
    reason_code        text,
    submitted_at       timestamptz not null,
    decided_at         timestamptz,
    created_at         timestamptz not null,
    updated_at         timestamptz not null,
    version            bigint      not null default 0
);

-- At most one open case per therapist.
create unique index verification_case_open_unique
    on verification_case (therapist_id)
    where status in ('PENDING', 'IN_REVIEW');
create index verification_case_status_idx on verification_case (status, submitted_at);

-- Identity documents and diplomas: metadata plus a storage reference, never the file itself.
create table verification_document (
    id          uuid        primary key,
    case_id     uuid        not null references verification_case (id) on delete cascade,
    kind        text        not null,
    storage_key text        not null,
    mime_type   text        not null,
    size_bytes  bigint      not null,
    scan_status text        not null default 'PENDING'
        check (scan_status in ('PENDING', 'CLEAN', 'INFECTED', 'FAILED')),
    uploaded_at timestamptz not null
);

create index verification_document_case_idx on verification_document (case_id);
