-- Availability, appointments and recurring series (BRIEF section 5.6).

-- A weekly window the therapist works, written in their own local time. Stored as a local time and
-- a day of week rather than instants so that a rule keeps meaning "Tuesdays, 9 to 5" across a
-- daylight-saving change; the conversion to UTC happens per date, in the therapist's zone.
create table availability_rule (
    id               uuid        primary key,
    therapist_id     uuid        not null,
    day_of_week      int         not null check (day_of_week between 1 and 7),
    start_local_time time        not null,
    end_local_time   time        not null,
    slot_minutes     int         not null check (slot_minutes > 0),
    buffer_minutes   int         not null default 0 check (buffer_minutes >= 0),
    valid_from       date,
    valid_to         date,
    created_at       timestamptz not null,
    updated_at       timestamptz not null,
    version          bigint      not null default 0,
    check (end_local_time > start_local_time)
);

create index availability_rule_therapist_idx on availability_rule (therapist_id, day_of_week);

create table availability_rule_format (
    rule_id uuid not null references availability_rule (id) on delete cascade,
    format  text not null check (format in ('VIDEO', 'AUDIO', 'TEXT')),
    primary key (rule_id, format)
);

-- A one-off deviation: time blocked out (holiday) or offered outside the weekly pattern.
create table availability_exception (
    id           uuid        primary key,
    therapist_id uuid        not null,
    starts_at    timestamptz not null,
    ends_at      timestamptz not null,
    kind         text        not null check (kind in ('BLOCK', 'EXTRA')),
    -- The therapist's own note. Never shown to patients: a slot is simply unavailable.
    note         text,
    created_at   timestamptz not null,
    check (ends_at > starts_at)
);

create index availability_exception_therapist_idx
    on availability_exception (therapist_id, starts_at, ends_at);

-- How a therapist wants bookings handled. Owned by scheduling, not by the therapist profile,
-- because it is a scheduling policy rather than something patients see.
create table therapist_booking_policy (
    therapist_id       uuid        primary key,
    auto_confirm       boolean     not null default true,
    -- Null means "use the platform default" from configuration.
    min_notice_minutes int,
    cancellation_window_minutes int,
    max_reschedules    int,
    created_at         timestamptz not null,
    updated_at         timestamptz not null,
    version            bigint      not null default 0
);

create table appointment_series (
    id           uuid        primary key,
    patient_id   uuid        not null,
    therapist_id uuid        not null,
    frequency    text        not null check (frequency in ('WEEKLY', 'BIWEEKLY')),
    -- The pattern, in the patient's own zone, so a series keeps its human meaning across DST.
    local_time   time        not null,
    zone         text        not null,
    format       text        not null check (format in ('VIDEO', 'AUDIO', 'TEXT')),
    start_date   date        not null,
    until_date   date,
    occurrences  int,
    status       text        not null check (status in ('ACTIVE', 'ENDED')),
    created_at   timestamptz not null,
    updated_at   timestamptz not null,
    version      bigint      not null default 0,
    check (until_date is not null or occurrences is not null)
);

create index appointment_series_patient_idx on appointment_series (patient_id, status);

create table appointment (
    id            uuid        primary key,
    patient_id    uuid        not null,
    therapist_id  uuid        not null,
    starts_at     timestamptz not null,
    ends_at       timestamptz not null,
    -- The zone the patient booked in, so reminders and the calendar read correctly for them.
    patient_zone  text        not null,
    format        text        not null check (format in ('VIDEO', 'AUDIO', 'TEXT')),
    status        text        not null
        check (status in ('REQUESTED', 'CONFIRMED', 'CANCELLED', 'COMPLETED', 'NO_SHOW',
                          'RESCHEDULED')),
    series_id     uuid        references appointment_series (id) on delete set null,
    cancelled_by  uuid,
    cancel_reason text,
    -- What it cost when it was booked; a later price change must not rewrite history.
    price_minor   bigint      not null check (price_minor >= 0),
    currency      varchar(3)  not null,
    reschedule_count int      not null default 0,
    confirmed_at  timestamptz,
    created_at    timestamptz not null,
    updated_at    timestamptz not null,
    version       bigint      not null default 0,
    check (ends_at > starts_at)
);

create index appointment_patient_idx on appointment (patient_id, starts_at desc);
create index appointment_therapist_idx on appointment (therapist_id, starts_at);
create index appointment_series_idx on appointment (series_id);

-- Double booking is prevented by the database, not by application checks, because two concurrent
-- bookings would both pass a read-then-write check (section 5.6). Only statuses that actually
-- occupy the therapist's calendar participate; a cancelled or rescheduled appointment frees its
-- slot immediately.
alter table appointment
    add constraint appointment_no_double_booking
    exclude using gist (
        therapist_id with =,
        tstzrange(starts_at, ends_at, '[)') with &&
    ) where (status in ('REQUESTED', 'CONFIRMED'));

-- A patient cannot be in two places at once either.
alter table appointment
    add constraint appointment_patient_no_overlap
    exclude using gist (
        patient_id with =,
        tstzrange(starts_at, ends_at, '[)') with &&
    ) where (status in ('REQUESTED', 'CONFIRMED'));

-- Signed, revocable token behind a patient's or therapist's calendar subscription feed. The token
-- is stored hashed: a leaked table must not hand out working feed URLs.
create table calendar_feed_token (
    id         uuid        primary key,
    user_id    uuid        not null,
    token_hash text        not null unique,
    created_at timestamptz not null,
    revoked_at timestamptz
);

create index calendar_feed_token_user_idx on calendar_feed_token (user_id) where revoked_at is null;
