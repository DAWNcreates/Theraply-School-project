-- Accounts, authentication, consents and notification preferences (BRIEF section 5.1).

create table users (
    id                    uuid        primary key,
    email                 text        not null,
    -- Lower-cased and trimmed; uniqueness is enforced on this column only.
    email_normalized      text        not null unique,
    password_hash         text,
    role                  text        not null check (role in ('PATIENT', 'THERAPIST', 'ADMIN')),
    status                text        not null check (status in ('PENDING', 'ACTIVE', 'SUSPENDED', 'DELETED')),
    locale                text        not null,
    time_zone             text        not null,
    country               text        not null,
    phone_number          text,
    phone_verified_at     timestamptz,
    date_of_birth         date,
    age_verified_at       timestamptz,
    failed_login_attempts int         not null default 0,
    locked_until          timestamptz,
    last_login_at         timestamptz,
    created_at            timestamptz not null,
    updated_at            timestamptz not null,
    version               bigint      not null default 0
);

create index users_role_status_idx on users (role, status);

-- Google / Apple sign-in. One account per provider subject.
create table external_identity (
    id         uuid        primary key,
    user_id    uuid        not null references users (id) on delete cascade,
    provider   text        not null check (provider in ('GOOGLE', 'APPLE')),
    subject    text        not null,
    created_at timestamptz not null,
    unique (provider, subject)
);

create index external_identity_user_idx on external_identity (user_id);

-- Refresh tokens are stored hashed. A family is one login session; reuse of a rotated token
-- revokes the whole family (ADR-0004).
create table refresh_token (
    id         uuid        primary key,
    user_id    uuid        not null references users (id) on delete cascade,
    family_id  uuid        not null,
    token_hash text        not null unique,
    issued_at  timestamptz not null,
    expires_at timestamptz not null,
    revoked_at timestamptz,
    used_at    timestamptz
);

create index refresh_token_family_idx on refresh_token (family_id);
create index refresh_token_expiry_idx on refresh_token (expires_at);

-- One-time codes (phone verification). Codes are stored hashed and attempt-limited.
create table otp_challenge (
    id          uuid        primary key,
    user_id     uuid        not null references users (id) on delete cascade,
    purpose     text        not null check (purpose in ('PHONE_VERIFICATION')),
    destination text        not null,
    code_hash   text        not null,
    attempts    int         not null default 0,
    created_at  timestamptz not null,
    expires_at  timestamptz not null,
    consumed_at timestamptz
);

create index otp_challenge_user_idx on otp_challenge (user_id, purpose, created_at desc);

-- Versioned consents (N4). History is kept: withdrawing writes withdrawn_at, it never deletes.
create table consent (
    id           uuid        primary key,
    user_id      uuid        not null references users (id) on delete cascade,
    type         text        not null check (type in
                     ('TERMS', 'PRIVACY', 'AI_PROCESSING', 'THERAPIST_DATA_ACCESS', 'JOURNAL_SHARING')),
    version      text        not null,
    granted_at   timestamptz not null,
    withdrawn_at timestamptz
);

-- At most one active consent per type per user.
create unique index consent_active_unique
    on consent (user_id, type) where withdrawn_at is null;
create index consent_user_idx on consent (user_id, type, granted_at desc);

create table notification_preference (
    id      uuid    primary key,
    user_id uuid    not null references users (id) on delete cascade,
    type    text    not null,
    channel text    not null check (channel in ('IN_APP', 'EMAIL', 'SMS', 'PUSH')),
    enabled boolean not null,
    unique (user_id, type, channel)
);
