-- One shared integration outbox and delivery log for every partner (plan Task 31).
--
-- Local only: written on a branch and NOT applied to any database yet.
--
-- The hotel saves each outgoing partner message here in the same transaction as
-- the business fact that caused it, then a delivery worker sends it. The worker's
-- transport is chosen per partner in the application (lib/integration-outbox.ts)
-- and is a mock today: nothing in this migration sends data anywhere.
--
--   pending ──claim──▶ delivering ──finish──▶ delivered
--                         │   ▲                 failed (retry after backoff) ──▶ claimable again
--                         │   └───────────────  dead   (parked: max attempts or permanent refusal)
--                         └─ lease expires ───▶ failed / dead, logged as DELIVERY_UNCONFIRMED
--
-- * Idempotent enqueue: one row per (partner, event type, source table, source id,
--   source version). The same content returns the original row; different content
--   under the same identity raises INTEGRATION_OUTBOX_CONFLICT.
-- * Ordering: messages that share an ordering_key are released one at a time, in
--   source version order. An undelivered (including dead) earlier message holds
--   the later ones back until it is delivered or requeued.
-- * Concurrent workers claim with FOR UPDATE SKIP LOCKED and a lease, so a row is
--   delivered by at most one worker at a time, and a stale worker cannot finish it.
-- * Every finished or abandoned attempt writes one integration_delivery_attempts row.
--
-- The only producer connected here is the existing Finance handoff: each new
-- finance_handoffs row also enqueues one finance message, by a new trigger. No
-- existing function body, endpoint or Finance contract changes. Fleet keeps its own
-- fleet_transport_outbox and delivery path. Existing handoff rows are not backfilled.
begin;

create table public.integration_outbox (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null default gen_random_uuid() unique,
  partner text not null
    check (partner in ('finance','workforce','fleet','restaurant','inventory','facilities')),
  event_type text not null check (event_type ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){1,3}$' and length(event_type) <= 80),
  schema_version integer not null default 1 check (schema_version between 1 and 1000),
  source_table text not null check (source_table ~ '^[a-z][a-z0-9_]{1,62}$'),
  source_id text not null check (length(source_id) between 1 and 200),
  source_version bigint not null default 1 check (source_version >= 1),
  ordering_key text check (length(ordering_key) between 1 and 200),
  occurred_at timestamptz not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 1048576),
  status text not null default 'pending'
    check (status in ('pending','delivering','delivered','failed','dead')),
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 8 check (max_attempts between 1 and 100),
  next_attempt_at timestamptz not null default now(),
  lease_id uuid,
  lease_until timestamptz,
  last_error text check (last_error ~ '^[A-Z][A-Z0-9_]{1,63}$'),
  partner_reference text check (length(partner_reference) between 1 and 200),
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint integration_outbox_source_unique unique (partner, event_type, source_table, source_id, source_version),
  constraint integration_outbox_lease_pair check ((lease_id is null) = (lease_until is null)),
  constraint integration_outbox_lease_only_delivering check (status = 'delivering' or lease_id is null),
  constraint integration_outbox_delivered_at check ((status = 'delivered') = (delivered_at is not null))
);
create index integration_outbox_due_idx on public.integration_outbox (partner, next_attempt_at)
  where status in ('pending','failed');
create index integration_outbox_leased_idx on public.integration_outbox (partner, lease_until)
  where status = 'delivering';
create index integration_outbox_order_idx on public.integration_outbox (partner, ordering_key, source_version, created_at)
  where ordering_key is not null and status <> 'delivered';
create index integration_outbox_status_idx on public.integration_outbox (status, created_at desc);

create table public.integration_delivery_attempts (
  id uuid primary key default gen_random_uuid(),
  outbox_id uuid not null references public.integration_outbox(id) on delete restrict,
  attempt integer not null check (attempt >= 1),
  transport text not null check (transport ~ '^[a-z][a-z0-9_-]{1,39}$'),
  outcome text not null check (outcome in ('delivered','retry','rejected','unconfirmed')),
  resulting_status text not null check (resulting_status in ('delivered','failed','dead')),
  error_code text check (error_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
  partner_reference text check (length(partner_reference) between 1 and 200),
  -- Already redacted by the worker: codes and counts, never personal data or credentials.
  detail jsonb not null default '{}'::jsonb check (jsonb_typeof(detail) = 'object' and octet_length(detail::text) <= 4096),
  duration_ms integer check (duration_ms between 0 and 600000),
  finished_at timestamptz not null default now(),
  constraint integration_delivery_attempts_once unique (outbox_id, attempt)
);
create index integration_delivery_attempts_recent_idx on public.integration_delivery_attempts (finished_at desc);

alter table public.integration_outbox enable row level security;
alter table public.integration_delivery_attempts enable row level security;
revoke all on public.integration_outbox, public.integration_delivery_attempts from public, anon, authenticated;
-- The server reads through service_role; every write goes through the functions below.
revoke all on public.integration_outbox, public.integration_delivery_attempts from service_role;
grant select on public.integration_outbox, public.integration_delivery_attempts to service_role;

-- A saved message never changes its identity or content, and the log is append-only.
create function public.integration_outbox_protect() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then raise exception 'INTEGRATION_OUTBOX_IMMUTABLE'; end if;
  if new.event_id is distinct from old.event_id or new.partner is distinct from old.partner
     or new.event_type is distinct from old.event_type or new.schema_version is distinct from old.schema_version
     or new.source_table is distinct from old.source_table or new.source_id is distinct from old.source_id
     or new.source_version is distinct from old.source_version or new.ordering_key is distinct from old.ordering_key
     or new.occurred_at is distinct from old.occurred_at or new.payload is distinct from old.payload
     or new.created_at is distinct from old.created_at then
    raise exception 'INTEGRATION_OUTBOX_IMMUTABLE';
  end if;
  if old.status = 'delivered' and new is distinct from old then
    raise exception 'INTEGRATION_OUTBOX_DELIVERED';
  end if;
  return new;
end;
$$;
create trigger integration_outbox_protect before update or delete on public.integration_outbox
  for each row execute function public.integration_outbox_protect();

create function public.integration_delivery_attempts_protect() returns trigger
language plpgsql set search_path = public as $$
begin
  raise exception 'INTEGRATION_DELIVERY_LOG_IMMUTABLE';
end;
$$;
create trigger integration_delivery_attempts_protect before update or delete on public.integration_delivery_attempts
  for each row execute function public.integration_delivery_attempts_protect();

-- Idempotent enqueue. Producers call it inside their own transaction.
create function public.integration_outbox_enqueue(
  p_partner text, p_event_type text, p_schema_version integer,
  p_source_table text, p_source_id text, p_source_version bigint,
  p_occurred_at timestamptz, p_payload jsonb,
  p_ordering_key text default null, p_event_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o integration_outbox%rowtype;
begin
  if p_partner is null or p_event_type is null or p_source_table is null or p_source_id is null
     or p_occurred_at is null or p_payload is null then
    raise exception 'INTEGRATION_OUTBOX_INVALID';
  end if;
  begin
    insert into integration_outbox(event_id, partner, event_type, schema_version, source_table, source_id,
      source_version, ordering_key, occurred_at, payload)
    values (coalesce(p_event_id, gen_random_uuid()), p_partner, p_event_type, coalesce(p_schema_version, 1),
      p_source_table, p_source_id, coalesce(p_source_version, 1), p_ordering_key, p_occurred_at, p_payload)
    on conflict (partner, event_type, source_table, source_id, source_version) do nothing
    returning * into o;
  exception when unique_violation then
    -- A caller-supplied event ID that already names a different message.
    raise exception 'INTEGRATION_OUTBOX_CONFLICT';
  end;
  if found then
    return jsonb_build_object('id', o.id, 'eventId', o.event_id, 'status', o.status, 'replayed', false);
  end if;

  select * into o from integration_outbox
  where partner = p_partner and event_type = p_event_type and source_table = p_source_table
    and source_id = p_source_id and source_version = coalesce(p_source_version, 1);
  if o.payload is distinct from p_payload or o.schema_version is distinct from coalesce(p_schema_version, 1)
     or o.ordering_key is distinct from p_ordering_key or o.occurred_at is distinct from p_occurred_at
     or (p_event_id is not null and o.event_id is distinct from p_event_id) then
    raise exception 'INTEGRATION_OUTBOX_CONFLICT';
  end if;
  return jsonb_build_object('id', o.id, 'eventId', o.event_id, 'status', o.status, 'replayed', true);
end;
$$;

-- Claim up to p_limit due messages for one partner. Abandoned leases are first
-- logged as unconfirmed attempts and returned to the queue (or parked at the limit).
create function public.integration_outbox_claim(
  p_partner text, p_lease uuid, p_limit integer default 10, p_lease_seconds integer default 60
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  claimed jsonb;
begin
  if p_partner is null or p_lease is null then raise exception 'INTEGRATION_OUTBOX_INVALID'; end if;

  with expired as (
    select id, attempts, max_attempts from integration_outbox
    where partner = p_partner and status = 'delivering' and lease_until <= now()
    for update skip locked
  ), logged as (
    insert into integration_delivery_attempts(outbox_id, attempt, transport, outcome, resulting_status, error_code)
    select id, greatest(attempts, 1), 'unknown', 'unconfirmed',
      case when attempts >= max_attempts then 'dead' else 'failed' end, 'DELIVERY_UNCONFIRMED'
    from expired
    on conflict (outbox_id, attempt) do nothing
  )
  update integration_outbox o set
    status = case when e.attempts >= e.max_attempts then 'dead' else 'failed' end,
    lease_id = null, lease_until = null, last_error = 'DELIVERY_UNCONFIRMED',
    next_attempt_at = now(), updated_at = now()
  from expired e where o.id = e.id;

  with due as (
    select o.id from integration_outbox o
    where o.partner = p_partner and o.status in ('pending','failed') and o.next_attempt_at <= now()
      and o.attempts < o.max_attempts
      and (o.ordering_key is null or not exists (
        select 1 from integration_outbox earlier
        where earlier.partner = o.partner and earlier.ordering_key = o.ordering_key
          and earlier.status <> 'delivered'
          and (earlier.source_version, earlier.created_at, earlier.id) < (o.source_version, o.created_at, o.id)))
    order by o.next_attempt_at, o.created_at, o.id
    limit least(greatest(coalesce(p_limit, 10), 1), 50)
    for update of o skip locked
  ), leased as (
    update integration_outbox o set status = 'delivering', attempts = o.attempts + 1,
      lease_id = p_lease,
      lease_until = now() + make_interval(secs => least(greatest(coalesce(p_lease_seconds, 60), 10), 600)),
      last_error = null, updated_at = now()
    from due where o.id = due.id
    returning o.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'eventId', event_id, 'partner', partner, 'eventType', event_type,
      'schemaVersion', schema_version, 'occurredAt', occurred_at,
      'source', jsonb_build_object('table', source_table, 'id', source_id, 'version', source_version),
      'orderingKey', ordering_key, 'attempt', attempts, 'maxAttempts', max_attempts, 'payload', payload)
    order by created_at, id), '[]'::jsonb)
  into claimed from leased;
  return claimed;
end;
$$;

-- Record one attempt's outcome. Only the worker holding the current lease may finish.
-- p_outcome: delivered | retry (temporary) | rejected (permanent: parks for review).
create function public.integration_outbox_finish(
  p_id uuid, p_lease uuid, p_transport text, p_outcome text,
  p_error_code text default null, p_partner_reference text default null,
  p_retry_after_seconds integer default null, p_detail jsonb default '{}'::jsonb,
  p_duration_ms integer default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o integration_outbox%rowtype;
  next_status text;
  reference text := nullif(btrim(coalesce(p_partner_reference, '')), '');
begin
  if p_outcome is null or p_outcome not in ('delivered','retry','rejected') then
    raise exception 'INTEGRATION_OUTBOX_INVALID';
  end if;
  if p_outcome <> 'delivered' and p_error_code is null then raise exception 'INTEGRATION_OUTBOX_INVALID'; end if;
  select * into o from integration_outbox where id = p_id for update;
  if not found or o.status <> 'delivering' or o.lease_id is distinct from p_lease then
    return jsonb_build_object('id', p_id, 'saved', false);
  end if;

  next_status := case
    when p_outcome = 'delivered' then 'delivered'
    when p_outcome = 'rejected' or o.attempts >= o.max_attempts then 'dead'
    else 'failed' end;

  update integration_outbox set status = next_status, lease_id = null, lease_until = null,
    last_error = case when next_status = 'delivered' then null else p_error_code end,
    partner_reference = coalesce(reference, partner_reference),
    delivered_at = case when next_status = 'delivered' then now() end,
    next_attempt_at = case when next_status = 'failed'
      then now() + make_interval(secs => least(greatest(coalesce(p_retry_after_seconds, 30), 1), 86400))
      else next_attempt_at end,
    updated_at = now()
  where id = o.id;

  insert into integration_delivery_attempts(outbox_id, attempt, transport, outcome, resulting_status,
    error_code, partner_reference, detail, duration_ms)
  values (o.id, o.attempts, p_transport, p_outcome, next_status,
    case when p_outcome = 'delivered' then null else p_error_code end, reference,
    coalesce(p_detail, '{}'::jsonb), p_duration_ms);

  if next_status = 'dead' then
    insert into audit_logs(user_id, action, entity_type, entity_id, before_data, after_data)
    values (null, 'integration_message_parked', 'integration_outbox', o.id::text,
      jsonb_build_object('partner', o.partner, 'eventType', o.event_type, 'attempts', o.attempts),
      jsonb_build_object('status', 'dead', 'errorCode', p_error_code, 'outcome', p_outcome));
  end if;
  return jsonb_build_object('id', o.id, 'saved', true, 'status', next_status, 'attempt', o.attempts);
end;
$$;

-- An Admin or Owner returns a parked message to the queue after fixing its cause.
-- Earlier attempts stay in the log; the message gets p_extra_attempts more tries.
create function public.integration_outbox_requeue(
  p_id uuid, p_actor uuid, p_reason text, p_extra_attempts integer default 3
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o integration_outbox%rowtype;
  reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  perform hotel_actor(p_actor, array['admin','owner']);
  if reason is null or length(reason) < 3 or length(reason) > 500 then raise exception 'INTEGRATION_REQUEUE_REASON_REQUIRED'; end if;
  select * into o from integration_outbox where id = p_id for update;
  if not found then raise exception 'INTEGRATION_OUTBOX_NOT_FOUND'; end if;
  if o.status <> 'dead' then raise exception 'INTEGRATION_OUTBOX_NOT_PARKED'; end if;
  update integration_outbox set status = 'pending', next_attempt_at = now(),
    max_attempts = least(o.attempts + least(greatest(coalesce(p_extra_attempts, 3), 1), 10), 100),
    updated_at = now()
  where id = o.id returning * into o;
  insert into audit_logs(user_id, action, entity_type, entity_id, before_data, after_data)
  values (p_actor, 'integration_message_requeued', 'integration_outbox', o.id::text,
    jsonb_build_object('status', 'dead', 'lastError', o.last_error, 'attempts', o.attempts),
    jsonb_build_object('status', 'pending', 'maxAttempts', o.max_attempts, 'reason', reason));
  return jsonb_build_object('id', o.id, 'status', o.status, 'maxAttempts', o.max_attempts);
end;
$$;

-- Producer: every new Finance handoff record is also one outgoing Finance message.
-- The payload is the handoff's existing operational fields; no new data is added.
create function public.integration_outbox_from_finance_handoff() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform integration_outbox_enqueue('finance', 'finance_handoff.' || new.kind, 1,
    'finance_handoffs', new.id::text, 1, new.created_at,
    jsonb_build_object('handoffId', new.id, 'kind', new.kind, 'sourceId', new.source_id,
      'businessDate', new.business_date, 'amountMinor', new.amount_centavos,
      'currency', new.currency, 'details', new.payload),
    null, null);
  return null;
end;
$$;
create trigger integration_outbox_finance_handoff after insert on public.finance_handoffs
  for each row execute function public.integration_outbox_from_finance_handoff();

revoke all on function public.integration_outbox_protect(), public.integration_delivery_attempts_protect(),
  public.integration_outbox_enqueue(text, text, integer, text, text, bigint, timestamptz, jsonb, text, uuid),
  public.integration_outbox_claim(text, uuid, integer, integer),
  public.integration_outbox_finish(uuid, uuid, text, text, text, text, integer, jsonb, integer),
  public.integration_outbox_requeue(uuid, uuid, text, integer),
  public.integration_outbox_from_finance_handoff()
  from public, anon, authenticated;
grant execute on function public.integration_outbox_protect(), public.integration_delivery_attempts_protect(),
  public.integration_outbox_enqueue(text, text, integer, text, text, bigint, timestamptz, jsonb, text, uuid),
  public.integration_outbox_claim(text, uuid, integer, integer),
  public.integration_outbox_finish(uuid, uuid, text, text, text, text, integer, jsonb, integer),
  public.integration_outbox_requeue(uuid, uuid, text, integer),
  public.integration_outbox_from_finance_handoff()
  to service_role;

commit;
