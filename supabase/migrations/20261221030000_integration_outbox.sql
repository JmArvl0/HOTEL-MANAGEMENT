-- One shared integration outbox and delivery log for every partner (plan Task 31).
--
-- Local only: written on a branch and NOT applied to any hosted database.
--
-- The hotel saves each outgoing partner message here in the same transaction as
-- the business fact that caused it, then a delivery worker sends it. Transports
-- are chosen per partner in the application (lib/integration-outbox.ts); only a
-- mock exists, and nothing in this migration sends data anywhere.
--
--   pending ──claim──▶ delivering ──finish──▶ delivered
--                         │                   failed  (retry after backoff) ──▶ claimable again
--                         │                   dead    (parked: attempt limit or permanent refusal)
--                         └─ lease expires ─▶ failed / dead, logged as DELIVERY_UNCONFIRMED
--   enqueue of a version older than one already queued for its ordering key ──▶ superseded
--
-- Delivery guarantees, stated plainly: at-least-once ATTEMPTS, not exactly-once
-- delivery and not guaranteed eventual delivery. A send whose result is unknown
-- (timeout, lost lease, result not saved) is retried with the same event_id, so
-- every receiver must deduplicate durably by event_id and ignore retry metadata
-- (attempt number, send time). A message can stay parked until a person acts.
--
-- * Real vs mock (delivery_mode): real messages ('live') are claimable only by a
--   'live' worker and finished only by a non-mock transport. Mock rows exist only
--   when explicitly enqueued as 'mock'. Producers always write 'live'. The two
--   queues are independent: identity, ordering, locks and lease cleanup are all
--   per mode, so test rows never affect real ones.
-- * Idempotent enqueue: one row per (partner, mode, event type, source table,
--   source id, source version); changed content under the same identity, or an
--   event ID reused within a mode, raises INTEGRATION_OUTBOX_CONFLICT.
-- * Ordering: an ordering key is serialized. Enqueue takes a per-key lock; a
--   version lower than one already queued for the key is saved as 'superseded'
--   and never sent. The claim releases only the oldest undelivered message of a
--   key (by source version, then by queue number for the same version), so a
--   delivering, failed or dead message holds back later ones.
-- * One message per claim, claimed right before it is sent, with a bounded lease.
--   Only the current lease can finish it; finishing twice with the same lease
--   returns the saved result.
-- * Every finished or abandoned attempt writes one integration_delivery_attempts
--   row. Logs keep allowlisted error codes, HTTP status, Retry-After and a
--   pattern-checked partner reference only. Every parking is audited.
--
-- Producer: every new finance_handoffs row also enqueues one 'live' Finance
-- message through an added trigger. Its producers are the refund_requests,
-- cash_shifts and hotel_night_audits triggers of 20261209010000: if the outbox
-- insert fails, the refund request, drawer close or day close rolls back with it.
-- No existing function body, endpoint or Finance contract changes. Fleet keeps
-- its own fleet_transport_outbox. Existing handoff rows are not backfilled.
begin;

create function public.integration_error_code_allowed(p_code text) returns boolean
language sql immutable set search_path = public as $$
  select p_code in ('DELIVERY_FAILED','DELIVERY_UNCERTAIN','DELIVERY_TIMEOUT','DELIVERY_UNCONFIRMED',
    'PARTNER_UNAVAILABLE','RATE_LIMITED','AUTH_FAILED','SCOPE_FORBIDDEN','SCHEMA_REJECTED',
    'MAPPING_MISSING','STATE_CONFLICT','IDEMPOTENCY_CONFLICT','REFERENCE_NOT_SAFE');
$$;

-- Partner references are identifiers, never free text: no spaces, @ or phone-like digit runs.
create function public.integration_reference_safe(p_reference text) returns boolean
language sql immutable set search_path = public as $$
  select p_reference ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$'
    and p_reference !~ '(^|[^A-Za-z0-9])[0-9]{10,}([^A-Za-z0-9]|$)';
$$;

create table public.integration_outbox (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null default gen_random_uuid(),
  -- Given out under the ordering key's lock, so it follows the order messages were queued.
  queue_no bigint generated always as identity,
  partner text not null
    check (partner in ('finance','workforce','fleet','restaurant','inventory','facilities')),
  delivery_mode text not null default 'live' check (delivery_mode in ('live','mock')),
  event_type text not null check (event_type ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){1,3}$' and octet_length(event_type) <= 80),
  schema_version integer not null default 1 check (schema_version between 1 and 1000),
  source_table text not null check (source_table ~ '^[a-z][a-z0-9_]{1,62}$'),
  source_id text not null check (octet_length(source_id) between 1 and 200),
  source_version bigint not null default 1 check (source_version >= 1),
  ordering_key text check (octet_length(ordering_key) between 1 and 200),
  occurred_at timestamptz not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 1048576),
  status text not null default 'pending'
    check (status in ('pending','delivering','delivered','failed','dead','superseded')),
  attempts integer not null default 0 check (attempts between 0 and 100),
  max_attempts integer not null default 8 check (max_attempts between 1 and 100),
  next_attempt_at timestamptz not null default now(),
  lease_id uuid,
  lease_until timestamptz,
  last_error text check (last_error = 'STALE_VERSION' or public.integration_error_code_allowed(last_error)),
  partner_reference text check (public.integration_reference_safe(partner_reference)),
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint integration_outbox_source_unique unique (partner, delivery_mode, event_type, source_table, source_id, source_version),
  constraint integration_outbox_event_mode_unique unique (delivery_mode, event_id),
  constraint integration_outbox_lease_pair check ((lease_id is null) = (lease_until is null)),
  constraint integration_outbox_lease_only_delivering check ((status = 'delivering') = (lease_id is not null)),
  constraint integration_outbox_delivered_at check ((status = 'delivered') = (delivered_at is not null)),
  -- A waiting message always has an attempt left, so it can never be stuck unclaimable.
  constraint integration_outbox_waiting_claimable check (status not in ('pending','failed') or attempts < max_attempts)
);
create index integration_outbox_due_idx on public.integration_outbox (partner, delivery_mode, next_attempt_at)
  where status in ('pending','failed');
create index integration_outbox_leased_idx on public.integration_outbox (partner, delivery_mode, lease_until)
  where status = 'delivering';
create index integration_outbox_order_idx on public.integration_outbox (partner, delivery_mode, ordering_key, source_version, queue_no)
  where ordering_key is not null and status not in ('delivered','superseded');
create index integration_outbox_status_idx on public.integration_outbox (status, created_at desc);

create table public.integration_delivery_attempts (
  id uuid primary key default gen_random_uuid(),
  outbox_id uuid not null references public.integration_outbox(id) on delete restrict,
  attempt integer not null check (attempt >= 1),
  lease_id uuid not null unique,
  transport text not null check (transport ~ '^[a-z][a-z0-9_-]{1,39}$'),
  outcome text not null check (outcome in ('delivered','retry','rejected','uncertain','unconfirmed')),
  resulting_status text not null check (resulting_status in ('delivered','failed','dead')),
  error_code text check (public.integration_error_code_allowed(error_code)),
  partner_reference text check (public.integration_reference_safe(partner_reference)),
  -- Allowlisted keys only: never personal data, partner free text or credentials.
  detail jsonb not null default '{}'::jsonb check (jsonb_typeof(detail) = 'object'
    and (detail - array['httpStatus','retryAfterSeconds']) = '{}'::jsonb
    and coalesce(jsonb_typeof(detail->'httpStatus'), 'number') = 'number'
    and coalesce(jsonb_typeof(detail->'retryAfterSeconds'), 'number') = 'number'),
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
     or new.delivery_mode is distinct from old.delivery_mode
     or new.event_type is distinct from old.event_type or new.schema_version is distinct from old.schema_version
     or new.source_table is distinct from old.source_table or new.source_id is distinct from old.source_id
     or new.source_version is distinct from old.source_version or new.ordering_key is distinct from old.ordering_key
     or new.occurred_at is distinct from old.occurred_at or new.payload is distinct from old.payload
     or new.queue_no is distinct from old.queue_no or new.created_at is distinct from old.created_at then
    raise exception 'INTEGRATION_OUTBOX_IMMUTABLE';
  end if;
  if old.status in ('delivered','superseded') and new is distinct from old then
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
  p_ordering_key text default null, p_event_id uuid default null, p_delivery_mode text default 'live'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o integration_outbox%rowtype;
  version bigint := coalesce(p_source_version, 1);
  initial text := 'pending';
begin
  if p_partner is null or p_event_type is null or p_source_table is null or p_source_id is null
     or p_occurred_at is null or p_payload is null or p_delivery_mode is null then
    raise exception 'INTEGRATION_OUTBOX_INVALID';
  end if;
  if p_ordering_key is not null then
    -- Serialize every enqueue for one ordering key, then refuse to send a late older version.
    perform pg_advisory_xact_lock(hashtextextended('integration-outbox:' || p_partner || ':' || p_delivery_mode || ':' || p_ordering_key, 0));
    if exists (select 1 from integration_outbox
               where partner = p_partner and ordering_key = p_ordering_key and delivery_mode = p_delivery_mode
                 and source_version > version and status <> 'superseded') then
      initial := 'superseded';
    end if;
  end if;
  begin
    insert into integration_outbox(event_id, partner, delivery_mode, event_type, schema_version, source_table,
      source_id, source_version, ordering_key, occurred_at, payload, status, last_error)
    values (coalesce(p_event_id, gen_random_uuid()), p_partner, p_delivery_mode, p_event_type,
      coalesce(p_schema_version, 1), p_source_table, p_source_id, version, p_ordering_key, p_occurred_at,
      p_payload, initial, case when initial = 'superseded' then 'STALE_VERSION' end)
    on conflict (partner, delivery_mode, event_type, source_table, source_id, source_version) do nothing
    returning * into o;
  exception when unique_violation then
    -- A caller-supplied event ID that already names a different message.
    raise exception 'INTEGRATION_OUTBOX_CONFLICT';
  end;
  if found then
    return jsonb_build_object('id', o.id, 'eventId', o.event_id, 'status', o.status, 'replayed', false);
  end if;

  select * into o from integration_outbox
  where partner = p_partner and event_type = p_event_type and source_table = p_source_table and delivery_mode = p_delivery_mode
    and source_id = p_source_id and source_version = version;
  if o.payload is distinct from p_payload or o.schema_version is distinct from coalesce(p_schema_version, 1)
     or o.ordering_key is distinct from p_ordering_key or o.occurred_at is distinct from p_occurred_at
     or (p_event_id is not null and o.event_id is distinct from p_event_id) then
    raise exception 'INTEGRATION_OUTBOX_CONFLICT';
  end if;
  return jsonb_build_object('id', o.id, 'eventId', o.event_id, 'status', o.status, 'replayed', true);
end;
$$;

-- Claim ONE due message for one partner and delivery mode, right before sending it.
-- Abandoned leases are first logged as unconfirmed attempts and returned to the
-- queue, or parked (and audited) at the attempt limit.
create function public.integration_outbox_claim(
  p_partner text, p_mode text, p_lease uuid, p_lease_seconds integer default 60
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o integration_outbox%rowtype;
begin
  if p_partner is null or p_lease is null or p_mode is null or p_mode not in ('live','mock') then
    raise exception 'INTEGRATION_OUTBOX_INVALID';
  end if;

  with expired as (
    select id, attempts, max_attempts, lease_id, event_type from integration_outbox
    where partner = p_partner and delivery_mode = p_mode and status = 'delivering' and lease_until <= now()
    for update skip locked
  ), logged as (
    insert into integration_delivery_attempts(outbox_id, attempt, lease_id, transport, outcome, resulting_status, error_code)
    select id, attempts, lease_id, 'unknown', 'unconfirmed',
      case when attempts >= max_attempts then 'dead' else 'failed' end, 'DELIVERY_UNCONFIRMED'
    from expired
  ), audited as (
    insert into audit_logs(user_id, action, entity_type, entity_id, before_data, after_data)
    select null, 'integration_message_parked', 'integration_outbox', id::text,
      jsonb_build_object('partner', p_partner, 'mode', p_mode, 'eventType', event_type, 'attempts', attempts),
      jsonb_build_object('status', 'dead', 'errorCode', 'DELIVERY_UNCONFIRMED', 'outcome', 'unconfirmed')
    from expired where attempts >= max_attempts
  )
  update integration_outbox m set
    status = case when e.attempts >= e.max_attempts then 'dead' else 'failed' end,
    lease_id = null, lease_until = null, last_error = 'DELIVERY_UNCONFIRMED',
    next_attempt_at = now(), updated_at = now()
  from expired e where m.id = e.id;

  select m.* into o from integration_outbox m
  where m.partner = p_partner and m.delivery_mode = p_mode
    and m.status in ('pending','failed') and m.next_attempt_at <= now()
    and (m.ordering_key is null or not exists (
      select 1 from integration_outbox earlier
      where earlier.partner = m.partner and earlier.ordering_key = m.ordering_key and earlier.delivery_mode = m.delivery_mode
        and earlier.status not in ('delivered','superseded')
        and (earlier.source_version, earlier.queue_no) < (m.source_version, m.queue_no)))
  order by m.next_attempt_at, m.created_at, m.id
  limit 1
  for update of m skip locked;
  if not found then return null; end if;

  update integration_outbox set status = 'delivering', attempts = attempts + 1, lease_id = p_lease,
    lease_until = now() + make_interval(secs => least(greatest(coalesce(p_lease_seconds, 60), 15), 300)),
    last_error = null, updated_at = now()
  where id = o.id
  returning * into o;
  return jsonb_build_object(
    'id', o.id, 'eventId', o.event_id, 'partner', o.partner, 'eventType', o.event_type,
    'schemaVersion', o.schema_version, 'occurredAt', o.occurred_at,
    'source', jsonb_build_object('table', o.source_table, 'id', o.source_id, 'version', o.source_version),
    'orderingKey', o.ordering_key, 'attempt', o.attempts, 'maxAttempts', o.max_attempts,
    'leaseUntil', o.lease_until, 'payload', o.payload);
end;
$$;

-- Record one attempt's outcome. Only the current lease may finish, and a mock
-- transport can never finish a real message. Repeating a finish with the same
-- lease returns the saved result. p_outcome: delivered | retry (temporary) |
-- uncertain (sent, result unknown) | rejected (permanent: parks for review).
create function public.integration_outbox_finish(
  p_id uuid, p_lease uuid, p_transport text, p_outcome text,
  p_error_code text default null, p_partner_reference text default null,
  p_retry_after_seconds integer default null, p_detail jsonb default '{}'::jsonb,
  p_duration_ms integer default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o integration_outbox%rowtype;
  previous integration_delivery_attempts%rowtype;
  next_status text;
  code text := p_error_code;
  reference text := nullif(btrim(coalesce(p_partner_reference, '')), '');
begin
  if p_outcome is null or p_outcome not in ('delivered','retry','uncertain','rejected') or p_transport is null then
    raise exception 'INTEGRATION_OUTBOX_INVALID';
  end if;
  if p_outcome <> 'delivered' and p_error_code is null then raise exception 'INTEGRATION_OUTBOX_INVALID'; end if;

  -- Lock first: a repeat that waited for the first finish then sees its saved result.
  select * into o from integration_outbox where id = p_id for update;
  select * into previous from integration_delivery_attempts where lease_id = p_lease;
  if found then
    -- The lease expired and was logged as unconfirmed: this worker no longer owns the message.
    if previous.outcome = 'unconfirmed' and previous.outbox_id = p_id then
      return jsonb_build_object('id', p_id, 'saved', false);
    end if;
    if previous.outbox_id is distinct from p_id or previous.outcome is distinct from p_outcome then
      raise exception 'INTEGRATION_OUTBOX_CONFLICT';
    end if;
    return jsonb_build_object('id', p_id, 'saved', true, 'replayed', true,
      'status', previous.resulting_status, 'attempt', previous.attempt);
  end if;
  if o.id is null or o.status <> 'delivering' or o.lease_id is distinct from p_lease then
    return jsonb_build_object('id', p_id, 'saved', false);
  end if;
  if (o.delivery_mode = 'mock') is distinct from (p_transport like 'mock-%') then
    raise exception 'INTEGRATION_TRANSPORT_MODE_MISMATCH';
  end if;
  if reference is not null and not integration_reference_safe(reference) then
    reference := null;
    if p_outcome = 'delivered' then code := 'REFERENCE_NOT_SAFE'; end if;
  end if;

  next_status := case
    when p_outcome = 'delivered' then 'delivered'
    when p_outcome = 'rejected' or o.attempts >= o.max_attempts then 'dead'
    else 'failed' end;

  update integration_outbox set status = next_status, lease_id = null, lease_until = null,
    last_error = case when next_status = 'delivered' then null else code end,
    partner_reference = coalesce(reference, partner_reference),
    delivered_at = case when next_status = 'delivered' then now() end,
    next_attempt_at = case when next_status = 'failed'
      then now() + make_interval(secs => least(greatest(coalesce(p_retry_after_seconds, 30), 1), 86400))
      else next_attempt_at end,
    updated_at = now()
  where id = o.id;

  insert into integration_delivery_attempts(outbox_id, attempt, lease_id, transport, outcome, resulting_status,
    error_code, partner_reference, detail, duration_ms)
  values (o.id, o.attempts, p_lease, p_transport, p_outcome, next_status,
    case when next_status = 'delivered' then nullif(code, p_error_code) else code end, reference,
    coalesce(p_detail, '{}'::jsonb), p_duration_ms);

  if next_status = 'dead' then
    insert into audit_logs(user_id, action, entity_type, entity_id, before_data, after_data)
    values (null, 'integration_message_parked', 'integration_outbox', o.id::text,
      jsonb_build_object('partner', o.partner, 'mode', o.delivery_mode, 'eventType', o.event_type, 'attempts', o.attempts),
      jsonb_build_object('status', 'dead', 'errorCode', code, 'outcome', p_outcome));
  end if;
  return jsonb_build_object('id', o.id, 'saved', true, 'replayed', false, 'status', next_status, 'attempt', o.attempts);
end;
$$;

-- An Admin or Owner returns a parked message to the queue after fixing its cause.
-- Earlier attempts stay in the log; the message gets p_extra_attempts more tries,
-- up to the 100-attempt ceiling, after which it stays parked.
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
  if o.attempts >= 100 then raise exception 'INTEGRATION_OUTBOX_ATTEMPT_LIMIT'; end if;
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

-- Producer: every new Finance handoff record is also one real outgoing Finance message.
-- The payload is the handoff's existing operational fields; no new data is added.
create function public.integration_outbox_from_finance_handoff() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform integration_outbox_enqueue('finance', 'finance_handoff.' || new.kind, 1,
    'finance_handoffs', new.id::text, 1, new.created_at,
    jsonb_build_object('handoffId', new.id, 'kind', new.kind, 'sourceId', new.source_id,
      'businessDate', new.business_date, 'amountMinor', new.amount_centavos,
      'currency', new.currency, 'details', new.payload),
    null, null, 'live');
  return null;
end;
$$;
create trigger integration_outbox_finance_handoff after insert on public.finance_handoffs
  for each row execute function public.integration_outbox_from_finance_handoff();

revoke all on function public.integration_error_code_allowed(text), public.integration_reference_safe(text),
  public.integration_outbox_protect(), public.integration_delivery_attempts_protect(),
  public.integration_outbox_enqueue(text, text, integer, text, text, bigint, timestamptz, jsonb, text, uuid, text),
  public.integration_outbox_claim(text, text, uuid, integer),
  public.integration_outbox_finish(uuid, uuid, text, text, text, text, integer, jsonb, integer),
  public.integration_outbox_requeue(uuid, uuid, text, integer),
  public.integration_outbox_from_finance_handoff()
  from public, anon, authenticated;
grant execute on function public.integration_error_code_allowed(text), public.integration_reference_safe(text),
  public.integration_outbox_protect(), public.integration_delivery_attempts_protect(),
  public.integration_outbox_enqueue(text, text, integer, text, text, bigint, timestamptz, jsonb, text, uuid, text),
  public.integration_outbox_claim(text, text, uuid, integer),
  public.integration_outbox_finish(uuid, uuid, text, text, text, text, integer, jsonb, integer),
  public.integration_outbox_requeue(uuid, uuid, text, integer),
  public.integration_outbox_from_finance_handoff()
  to service_role;

commit;
