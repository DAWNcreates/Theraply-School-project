-- Platform analytics and data-subject rights (BRIEF sections 5.16, N9, N12).
--
-- The analytics table holds counts and nothing else: no identifiers, no free text, no row that
-- describes one person. A number below the suppression threshold is not stored as a small number
-- and hidden later — it is never a useful number in the first place, so the API withholds it and
-- says so, rather than letting a reader infer a cohort of one.

create table daily_platform_metrics (
    metric_date              date    primary key,
    -- Accounts
    total_users              int     not null default 0,
    total_patients           int     not null default 0,
    total_therapists         int     not null default 0,
    new_users                int     not null default 0,
    active_users             int     not null default 0,
    -- Care and scheduling
    active_care_relationships int    not null default 0,
    appointments_booked      int     not null default 0,
    appointments_completed   int     not null default 0,
    appointments_cancelled   int     not null default 0,
    appointments_no_show     int     not null default 0,
    average_session_minutes  numeric(6, 2),
    -- Contact
    messages_sent            int     not null default 0,
    conversations_active     int     not null default 0,
    -- Wellbeing and safety (counts of events, never their content)
    journal_entries_written  int     not null default 0,
    check_ins_recorded       int     not null default 0,
    safety_incidents_opened  int     not null default 0,
    moderation_cases_opened  int     not null default 0,
    computed_at              timestamptz not null
);

-- Weekly retention cohorts: how many of the accounts created in one week were still active in a
-- later week. Counts only, and the API suppresses any cohort smaller than k.
create table weekly_retention_cohort (
    cohort_week   date not null,
    weeks_since   int  not null check (weeks_since >= 0),
    cohort_size   int  not null,
    active_users  int  not null,
    computed_at   timestamptz not null,
    primary key (cohort_week, weeks_since)
);

-- A patient's request for their data or for erasure (N12).
--
-- The request is a record of what was asked and when, so that the audit log and the patient can
-- both account for it. The export payload itself is never stored here: it is built on demand and
-- handed to the patient, because a file of everything about someone, sitting in a table, is exactly
-- the thing this feature exists to give them control over.
create table privacy_request (
    id           uuid        primary key,
    user_id      uuid        not null,
    kind         text        not null check (kind in ('EXPORT', 'ERASURE')),
    status       text        not null
        check (status in ('REQUESTED', 'COMPLETED', 'REFUSED')),
    -- Why an erasure was refused, as a code: legal hold, open billing, and so on.
    refusal_code varchar(60),
    requested_at timestamptz not null,
    completed_at timestamptz,
    -- What erasure actually removed, as counts per area. No content, ever.
    summary      jsonb
);

create index privacy_request_user_idx on privacy_request (user_id, requested_at desc);

-- Erasure redacts the person's own messages rather than deleting the rows: the other side of the
-- conversation is the therapist's record too, and a conversation with holes punched in it reads as
-- if nothing was ever said. The body becomes empty and the moment is recorded, so a client can say
-- "this message was removed" instead of showing a blank.
--
-- Empty rather than null because a TEXT message is required to have a body; the existing check
-- constraint stays exactly as it is.
alter table message add column redacted_at timestamptz;
