-- Append-only audit log (N6). No content is ever stored here, only ids and event types.
create table audit_event (
    id                 uuid        primary key,
    occurred_at        timestamptz not null,
    actor_id           uuid,
    actor_role         text        not null,
    action             text        not null,
    resource_type      text        not null,
    resource_id        text,
    subject_patient_id uuid,
    outcome            text        not null check (outcome in ('SUCCESS', 'DENIED', 'FAILURE')),
    ip_hash            text,
    correlation_id     text
);

create index audit_event_subject_idx on audit_event (subject_patient_id, occurred_at desc);
create index audit_event_actor_idx   on audit_event (actor_id, occurred_at desc);
create index audit_event_action_idx  on audit_event (action, occurred_at desc);

-- The database itself refuses to alter history, independent of application code.
create function audit_event_immutable() returns trigger
    language plpgsql as $$
begin
    raise exception 'audit_event is append-only (% not allowed)', tg_op
        using errcode = 'insufficient_privilege';
end;
$$;

create trigger audit_event_no_update_delete
    before update or delete on audit_event
    for each row execute function audit_event_immutable();

create trigger audit_event_no_truncate
    before truncate on audit_event
    for each statement execute function audit_event_immutable();
