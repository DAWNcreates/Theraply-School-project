-- Content library and billing (BRIEF sections 5.12, 5.14).
--
-- The business model is undecided, so what is built here is a mechanism: plans carry a set of
-- features, and entitlement is "does any active subscription covering this user grant it?".
-- Pay-per-session, monthly subscriptions, student plans, premium tiers and organisation plans are
-- all expressible without a schema change.

create table content_item (
    id               uuid        primary key,
    type             text        not null
        check (type in ('ARTICLE', 'VIDEO', 'COURSE', 'WEBINAR', 'GUIDED_EXERCISE')),
    title            text        not null,
    summary          text,
    -- Article text, for the types that carry it.
    body             text,
    -- External media. No video is hosted here (section 5.12).
    url              text,
    language         varchar(8)  not null,
    status           text        not null check (status in ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
    author_id        uuid,
    duration_minutes int check (duration_minutes > 0),
    -- Set when a premium plan feature is needed to open it.
    requires_feature text,
    published_at     timestamptz,
    created_at       timestamptz not null,
    updated_at       timestamptz not null,
    version          bigint      not null default 0
);

create index content_item_published_idx on content_item (status, language, published_at desc);
-- Free-text search over title and summary; the body is not indexed, it is often a URL's worth of
-- nothing.
create index content_item_search_idx
    on content_item using gin (theraply_unaccent(lower(title || ' ' || coalesce(summary, ''))) gin_trgm_ops);

create table content_item_topic (
    item_id uuid not null references content_item (id) on delete cascade,
    topic   text not null,
    primary key (item_id, topic)
);

create index content_item_topic_lookup_idx on content_item_topic (topic);

create table content_progress (
    item_id        uuid        not null references content_item (id) on delete cascade,
    user_id        uuid        not null,
    percent        int         not null default 0 check (percent between 0 and 100),
    last_viewed_at timestamptz not null,
    completed_at   timestamptz,
    primary key (item_id, user_id)
);

create index content_progress_user_idx on content_progress (user_id, last_viewed_at desc);

-- A plan is a named bundle of features at a price. The features are what entitlement reads; the
-- price and interval are what billing charges.
create table plan (
    id          uuid        primary key,
    code        text        not null unique,
    name        text        not null,
    price_minor bigint      not null check (price_minor >= 0),
    currency    varchar(3)  not null,
    -- NONE expresses a one-off or a free plan without a special case.
    interval    text        not null check (interval in ('NONE', 'MONTHLY', 'YEARLY')),
    audience    text        not null check (audience in ('PATIENT', 'STUDENT', 'ORGANIZATION')),
    active      boolean     not null default true,
    created_at  timestamptz not null,
    updated_at  timestamptz not null,
    version     bigint      not null default 0
);

create table plan_feature (
    plan_id uuid not null references plan (id) on delete cascade,
    feature text not null,
    primary key (plan_id, feature)
);

create table organization (
    id         uuid        primary key,
    name       text        not null,
    created_at timestamptz not null
);

-- Organisation plans entitle every member, so membership is part of the entitlement lookup.
create table organization_member (
    organization_id uuid        not null references organization (id) on delete cascade,
    user_id         uuid        not null,
    joined_at       timestamptz not null,
    primary key (organization_id, user_id)
);

create index organization_member_user_idx on organization_member (user_id);

-- The subject is a user or an organisation; which one is said explicitly rather than inferred from
-- whether a nullable column happens to be set.
create table subscription (
    id                   uuid        primary key,
    subject_id           uuid        not null,
    subject_type         text        not null check (subject_type in ('USER', 'ORGANIZATION')),
    plan_id              uuid        not null references plan (id),
    status               text        not null
        check (status in ('TRIALING', 'ACTIVE', 'PAST_DUE', 'CANCELLED', 'EXPIRED')),
    current_period_start timestamptz not null,
    current_period_end   timestamptz,
    cancel_at_period_end boolean     not null default false,
    created_at           timestamptz not null,
    updated_at           timestamptz not null,
    version              bigint      not null default 0
);

create index subscription_subject_idx on subscription (subject_id, status);
-- One live subscription per subject per plan: re-subscribing to the same plan renews rather than
-- stacking.
create unique index subscription_one_live_per_plan
    on subscription (subject_id, plan_id)
    where status in ('TRIALING', 'ACTIVE', 'PAST_DUE');

create table payment (
    id              uuid        primary key,
    payer_id        uuid        not null,
    amount_minor    bigint      not null check (amount_minor >= 0),
    currency        varchar(3)  not null,
    status          text        not null
        check (status in ('PENDING', 'SUCCEEDED', 'FAILED', 'REFUNDED')),
    purpose         text        not null check (purpose in ('SUBSCRIPTION', 'SESSION')),
    subscription_id uuid        references subscription (id),
    appointment_id  uuid,
    -- The gateway's identifier. Unique, so a webhook replayed by the provider cannot be applied
    -- twice (section 5.14: payment operations are idempotent).
    provider_ref    text unique,
    -- The caller's own key, so a retried request does not charge twice either.
    idempotency_key text unique,
    failure_code    text,
    created_at      timestamptz not null,
    updated_at      timestamptz not null,
    version         bigint      not null default 0
);

create index payment_payer_idx on payment (payer_id, created_at desc);

create table invoice (
    id           uuid        primary key,
    payer_id     uuid        not null,
    number       text        not null unique,
    amount_minor bigint      not null check (amount_minor >= 0),
    currency     varchar(3)  not null,
    payment_id   uuid        references payment (id),
    issued_at    timestamptz not null
);

create index invoice_payer_idx on invoice (payer_id, issued_at desc);

-- Every webhook the gateway ever sends, recorded before it is acted on. The unique event id is
-- what makes replay harmless: a second delivery finds the row and stops.
create table billing_webhook_event (
    id           uuid        primary key,
    provider     text        not null,
    event_id     text        not null,
    event_type   text        not null,
    payload      jsonb       not null,
    processed_at timestamptz,
    received_at  timestamptz not null,
    unique (provider, event_id)
);
