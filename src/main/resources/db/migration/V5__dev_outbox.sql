-- Where fake SMS/email/push adapters write instead of calling a provider (demo and dev only).
-- Never used under the prod profile: the fake senders are NonProductionComponents and the
-- ProductionSafetyGuard refuses to start while any of them is active.
create table dev_outbox (
    id          uuid        primary key,
    sent_at     timestamptz not null,
    channel     text        not null,
    destination text        not null,
    subject     text,
    body        text
);

create index dev_outbox_sent_at_idx on dev_outbox (sent_at desc);
