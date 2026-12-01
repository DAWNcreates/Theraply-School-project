-- Safety pipeline, incidents, crisis resources and moderation (BRIEF sections 5.15, 5.16, 6.4).
--
-- Everything clinical in this phase — the risk levels' meaning, the lexicon, the escalation policy
-- and every crisis contact — is a placeholder that qualified mental-health professionals must
-- design and sign off before any real use. TODO(clinical-review), docs/OPEN_QUESTIONS.md #10, #11.

-- One assessment of one piece of text. The text itself is NOT stored: an assessment records what
-- was decided and why, never what the person wrote (N7). Re-reading the source is a deliberate,
-- audited act through the module that owns it.
create table risk_assessment (
    id               uuid        primary key,
    source           text        not null
        check (source in ('MESSAGE', 'JOURNAL', 'AI_INPUT', 'AI_OUTPUT')),
    source_ref       uuid,
    patient_id       uuid        not null,
    level            text        not null
        check (level in ('NONE', 'LOW', 'ELEVATED', 'HIGH', 'IMMINENT')),
    rule_level       text        not null,
    classifier_level text,
    -- Category codes, comma-separated. Codes only, never matched phrases.
    categories       text        not null default '',
    confidence       numeric(4, 3),
    -- True when the classifier failed and the decision fell back to the rule layer alone.
    degraded         boolean     not null default false,
    lexicon_version  text        not null,
    created_at       timestamptz not null
);

create index risk_assessment_patient_idx on risk_assessment (patient_id, created_at desc);

create table safety_incident (
    id                uuid        primary key,
    patient_id        uuid        not null,
    assessment_id     uuid        references risk_assessment (id),
    kind              text        not null check (kind in ('RISK', 'SAFETY_DEGRADED')),
    level             text        not null
        check (level in ('NONE', 'LOW', 'ELEVATED', 'HIGH', 'IMMINENT')),
    urgent            boolean     not null default false,
    status            text        not null
        check (status in ('OPEN', 'ACKNOWLEDGED', 'IN_REVIEW', 'RESOLVED')),
    source            text        not null,
    source_ref        uuid,
    -- SLA timestamps (section 6.4).
    opened_at         timestamptz not null,
    acknowledged_at   timestamptz,
    acknowledged_by   uuid,
    review_started_at timestamptz,
    resolved_at       timestamptz,
    resolved_by       uuid,
    -- A code, never a narrative: an incident record is read by more people than the case notes.
    resolution_code   text,
    version           bigint      not null default 0
);

create index safety_incident_status_idx on safety_incident (status, urgent desc, opened_at);
create index safety_incident_patient_open_idx on safety_incident (patient_id)
    where status <> 'RESOLVED';

-- Crisis resources are data (section 6.4). A row is only ever served in production once a named
-- person has verified it; seeded rows are placeholders and say so in every field a person reads.
create table crisis_resource (
    id          uuid        primary key,
    country     varchar(2)  not null,
    language    varchar(8)  not null,
    type        text        not null check (type in ('HOTLINE', 'TEXT_LINE', 'EMERGENCY', 'WEBSITE')),
    name        text        not null,
    contact     text        not null,
    hours       text,
    placeholder boolean     not null default false,
    verified_by text,
    verified_at timestamptz,
    active      boolean     not null default true,
    created_at  timestamptz not null,
    updated_at  timestamptz not null,
    version     bigint      not null default 0,
    -- A placeholder can never be marked verified: verifying means replacing it with a real row.
    check (not (placeholder and verified_at is not null))
);

create index crisis_resource_lookup_idx on crisis_resource (country, language, active);

-- Deliberately fictitious. These exist so the pipeline has something to show in demo; the contact
-- field cannot be dialled and says so. Do NOT replace with numbers from memory or the web without
-- a professional verifying them (section 6.4).
insert into crisis_resource (id, country, language, type, name, contact, hours, placeholder,
                             active, created_at, updated_at)
values
    ('00000000-0000-0000-0000-00000000c001', 'FR', 'fr', 'HOTLINE',
     'PLACEHOLDER — ligne d''écoute (non vérifiée)', 'PLACEHOLDER — NOT A REAL NUMBER',
     'PLACEHOLDER', true, true, now(), now()),
    ('00000000-0000-0000-0000-00000000c002', 'FR', 'fr', 'EMERGENCY',
     'PLACEHOLDER — urgences (non vérifié)', 'PLACEHOLDER — NOT A REAL NUMBER',
     'PLACEHOLDER', true, true, now(), now()),
    ('00000000-0000-0000-0000-00000000c003', 'GB', 'en', 'HOTLINE',
     'PLACEHOLDER — listening line (unverified)', 'PLACEHOLDER — NOT A REAL NUMBER',
     'PLACEHOLDER', true, true, now(), now()),
    ('00000000-0000-0000-0000-00000000c004', 'GB', 'en', 'EMERGENCY',
     'PLACEHOLDER — emergency services (unverified)', 'PLACEHOLDER — NOT A REAL NUMBER',
     'PLACEHOLDER', true, true, now(), now());

-- Moderation (section 5.16).
create table moderation_report (
    id          uuid        primary key,
    reporter_id uuid        not null,
    target_type text        not null check (target_type in ('USER', 'MESSAGE', 'REVIEW', 'CONTENT')),
    target_id   uuid        not null,
    reason_code text        not null,
    -- The reporter's own words. Encrypted: a report about abuse can quote the abuse (N5).
    details     text,
    status      text        not null check (status in ('OPEN', 'IN_CASE', 'CLOSED')),
    created_at  timestamptz not null,
    version     bigint      not null default 0
);

create index moderation_report_status_idx on moderation_report (status, created_at);

create table moderation_case (
    id          uuid        primary key,
    report_id   uuid        not null unique references moderation_report (id),
    assignee_id uuid,
    -- Whose account or content is under review, when that is known at report time.
    subject_user_id uuid,
    status      text        not null check (status in ('OPEN', 'RESOLVED')),
    action      text check (action in ('DISMISS', 'WARN', 'HIDE', 'SUSPEND')),
    -- The reported content as it stood when it was reported, encrypted. This is the ONLY place an
    -- administrator can see a message body, and only by stating a reason, which is audited.
    snapshot    text,
    incident_id uuid        references safety_incident (id),
    created_at  timestamptz not null,
    resolved_at timestamptz,
    version     bigint      not null default 0
);

create index moderation_case_status_idx on moderation_case (status, created_at);

create table moderation_case_event (
    id         uuid        primary key,
    case_id    uuid        not null references moderation_case (id) on delete cascade,
    actor_id   uuid        not null,
    kind       text        not null,
    -- A moderator's note. Encrypted; it may paraphrase the content under review.
    note       text,
    created_at timestamptz not null
);

create index moderation_case_event_case_idx on moderation_case_event (case_id, created_at);
