-- Review of parked integration messages: retry and skip (plan Task 34).
--
-- Builds on 20261221030000_integration_outbox.sql, which must be applied first.
--
--   dead ──retry (Admin or Owner)──▶ pending   same event ID, up to three more attempts
--        └─skip  (Owner only)──────▶ skipped   final: kept, never delivered, never changed again
--
-- * Neither action sends anything. A retry goes back to the queue ahead of the
--   later messages of its ordering key. A skip stops holding them back: the claim
--   then releases the next oldest one only, and a late version older than the
--   skipped one is still superseded at enqueue.
-- * Finance messages cannot be skipped, in either mode.
-- * A Finance message is sent only while its handoff still waits for Finance. Once
--   the handoff has an answer (accepted, paid or rejected) the message becomes
--   'withdrawn', so a refund that is already paid is never sent to be paid again:
--     - answering the handoff withdraws its waiting or parked message in the same
--       transaction (integration_outbox_finance_answer);
--     - the claim withdraws any that are left, such as one that was being sent;
--     - a refund cannot be marked paid while its message is being sent.
--   A withdrawn message with attempts > 0 may already have reached Finance; its
--   audit row keeps the attempts and the last problem.
-- * One function does both retry and skip, so there is no path without a request key, the attempt
--   count the user saw, a reason and an audit row in the same transaction. It
--   replaces integration_outbox_requeue.
-- * integration_outbox_overview is the only read the panel uses. It never selects
--   a payload and reads one delivery mode at a time.
begin;

alter table public.integration_outbox drop constraint integration_outbox_status_check;
alter table public.integration_outbox add constraint integration_outbox_status_check
  check (status in ('pending','delivering','delivered','failed','dead','superseded','skipped','withdrawn'));
alter table public.integration_outbox add constraint integration_outbox_finance_not_skipped
  check (status <> 'skipped' or partner <> 'finance');

-- Messages that hold back, or wait in, their ordering key.
drop index public.integration_outbox_order_idx;
create index integration_outbox_order_idx on public.integration_outbox (partner, delivery_mode, ordering_key, source_version, queue_no)
  where ordering_key is not null and status not in ('delivered','superseded','skipped','withdrawn');

-- Same as 20261221030000, plus: skipped is final and is reached only from parked;
-- withdrawn is final and is never set on a message that is being sent.
create or replace function public.integration_outbox_protect() returns trigger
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
  if old.status = 'skipped' and new is distinct from old then
    raise exception 'INTEGRATION_OUTBOX_SKIPPED';
  end if;
  if new.status = 'skipped' and old.status not in ('dead','skipped') then
    raise exception 'INTEGRATION_OUTBOX_NOT_PARKED';
  end if;
  if old.status = 'withdrawn' and new is distinct from old then
    raise exception 'INTEGRATION_OUTBOX_WITHDRAWN';
  end if;
  if new.status = 'withdrawn' and old.status not in ('pending','failed','dead','withdrawn') then
    raise exception 'INTEGRATION_OUTBOX_NOT_WAITING';
  end if;
  return new;
end;
$$;

-- Withdraw waiting or parked Finance messages whose handoff already has an answer.
-- Null arguments mean every handoff or both modes.
create function public.integration_outbox_withdraw_answered(p_handoff uuid, p_mode text) returns integer
language sql security definer set search_path = public as $$
  with answered as (
    select m.id, m.status, m.partner, m.delivery_mode, m.event_type, m.attempts, m.last_error,
      h.status as answer, h.decided_by
    from integration_outbox m
    join finance_handoffs h on h.id::text = m.source_id
    where m.partner = 'finance' and m.source_table = 'finance_handoffs' and m.status in ('pending','failed','dead')
      and h.status <> 'ready_for_finance'
      and (p_handoff is null or h.id = p_handoff) and (p_mode is null or m.delivery_mode = p_mode)
    for update of m skip locked
  ), audited as (
    insert into audit_logs(user_id, action, entity_type, entity_id, before_data, after_data)
    select decided_by, 'integration_message_withdrawn', 'integration_outbox', id::text,
      jsonb_build_object('status', status, 'partner', partner, 'mode', delivery_mode, 'eventType', event_type,
        'attempts', attempts, 'lastError', last_error),
      jsonb_build_object('status', 'withdrawn', 'handoffStatus', answer)
    from answered
  ), withdrawn as (
    update integration_outbox m set status = 'withdrawn', updated_at = now()
    from answered a where m.id = a.id returning m.id
  )
  select count(*)::integer from withdrawn;
$$;

-- An answer to a handoff withdraws its message in the same transaction. The row
-- lock makes the answer and a claim take turns: the claim either finds the
-- message withdrawn, or has it leased and a payout is refused until that ends.
create function public.integration_outbox_finance_answer() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from integration_outbox
  where partner = 'finance' and source_table = 'finance_handoffs' and source_id = new.id::text
  order by id for update;
  if new.status = 'paid' and exists (
    select 1 from integration_outbox
    where partner = 'finance' and delivery_mode = 'live' and source_table = 'finance_handoffs'
      and source_id = new.id::text and status = 'delivering' and lease_until > now()) then
    raise exception 'FINANCE_HANDOFF_SENDING';
  end if;
  perform integration_outbox_withdraw_answered(new.id, null);
  return null;
end;
$$;
create trigger integration_outbox_finance_answer after update of status on public.finance_handoffs
  for each row when (new.status is distinct from old.status)
  execute function public.integration_outbox_finance_answer();

-- Same as 20261221030000, except that a skipped or withdrawn message no longer holds back its
-- ordering key, and answered Finance handoffs are withdrawn before a message is chosen.
create or replace function public.integration_outbox_claim(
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

  if p_partner = 'finance' then perform integration_outbox_withdraw_answered(null, p_mode); end if;

  select m.* into o from integration_outbox m
  where m.partner = p_partner and m.delivery_mode = p_mode
    and m.status in ('pending','failed') and m.next_attempt_at <= now()
    and (m.ordering_key is null or not exists (
      select 1 from integration_outbox earlier
      where earlier.partner = m.partner and earlier.ordering_key = m.ordering_key and earlier.delivery_mode = m.delivery_mode
        and earlier.status not in ('delivered','superseded','skipped','withdrawn')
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

-- How many later messages of the same partner, mode and ordering key wait behind this one.
create function public.integration_outbox_held_back(p_id uuid) returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::integer
  from integration_outbox m
  join integration_outbox later on later.partner = m.partner and later.delivery_mode = m.delivery_mode
    and later.ordering_key = m.ordering_key and later.status not in ('delivered','superseded','skipped','withdrawn')
    and (later.source_version, later.queue_no) > (m.source_version, m.queue_no)
  where m.id = p_id;
$$;

drop function public.integration_outbox_requeue(uuid, uuid, text, integer);

-- p_action 'retry' (Admin or Owner) or 'skip' (Owner). p_expected_attempts is the
-- attempt count on the user's screen. Repeating a request key returns the saved result.
create function public.integration_outbox_review(
  p_key uuid, p_id uuid, p_actor uuid, p_action text, p_expected_attempts integer, p_reason text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o integration_outbox%rowtype;
  before_attempts integer;
  before_error text;
  held integer;
  reason text := btrim(coalesce(p_reason, ''));
  payload jsonb;
  result jsonb;
begin
  if p_id is null or p_expected_attempts is null or p_action is null or p_action not in ('retry','skip') then
    raise exception 'INTEGRATION_OUTBOX_INVALID';
  end if;
  perform hotel_actor(p_actor, case p_action when 'skip' then array['owner'] else array['admin','owner'] end);
  if length(reason) not between 3 and 500 then raise exception 'INTEGRATION_REVIEW_REASON_REQUIRED'; end if;

  payload := jsonb_build_object('expectedAttempts', p_expected_attempts, 'reason', reason);
  result := hotel_request_result(p_key, 'integration_outbox_' || p_action, p_id::text, p_actor, payload);
  if result is not null then return result; end if;

  -- The row lock gives a concurrent retry and skip exactly one winner.
  select * into o from integration_outbox where id = p_id for update;
  if not found then raise exception 'INTEGRATION_OUTBOX_NOT_FOUND'; end if;
  if o.status <> 'dead' then raise exception 'INTEGRATION_OUTBOX_NOT_PARKED'; end if;
  if o.attempts <> p_expected_attempts then raise exception 'INTEGRATION_OUTBOX_STALE'; end if;
  if p_action = 'skip' and o.partner = 'finance' then raise exception 'INTEGRATION_OUTBOX_FINANCE_SKIP_BLOCKED'; end if;
  if p_action = 'retry' and o.attempts >= 100 then raise exception 'INTEGRATION_OUTBOX_ATTEMPT_LIMIT'; end if;

  before_attempts := o.attempts;
  before_error := o.last_error;
  held := integration_outbox_held_back(o.id);
  if p_action = 'retry' then
    update integration_outbox set status = 'pending', next_attempt_at = now(),
      max_attempts = least(attempts + 3, 100), updated_at = now()
    where id = o.id returning * into o;
  else
    update integration_outbox set status = 'skipped', updated_at = now()
    where id = o.id returning * into o;
  end if;

  insert into audit_logs(user_id, action, entity_type, entity_id, before_data, after_data)
  values (p_actor, case p_action when 'retry' then 'integration_message_requeued' else 'integration_message_skipped' end,
    'integration_outbox', o.id::text,
    jsonb_build_object('status', 'dead', 'partner', o.partner, 'mode', o.delivery_mode, 'eventType', o.event_type,
      'attempts', before_attempts, 'lastError', before_error),
    jsonb_build_object('status', o.status, 'attempts', o.attempts, 'maxAttempts', o.max_attempts,
      'heldBack', held, 'reason', reason));

  result := jsonb_build_object('id', o.id, 'eventId', o.event_id, 'status', o.status,
    'attempts', o.attempts, 'maxAttempts', o.max_attempts, 'heldBack', held);
  insert into hotel_operation_requests(id, action, entity, actor, payload, result)
  values (p_key, 'integration_outbox_' || p_action, o.id::text, p_actor, payload, result);
  return result;
end;
$$;

-- What the panel shows for one delivery mode: counts and the last message per partner,
-- and the oldest 100 parked messages with their latest 20 attempts. No payloads.
create function public.integration_outbox_overview(p_mode text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if p_mode is null or p_mode not in ('live','mock') then raise exception 'INTEGRATION_OUTBOX_INVALID'; end if;
  return jsonb_build_object(
    'partners', coalesce((
      select jsonb_agg(jsonb_build_object('partner', c.partner, 'counts', c.counts, 'last', (
          select jsonb_build_object('eventType', l.event_type, 'status', l.status, 'createdAt', l.created_at)
          from integration_outbox l where l.partner = c.partner and l.delivery_mode = p_mode
          order by l.queue_no desc limit 1)) order by c.partner)
      from (select partner, jsonb_object_agg(status, n) as counts
            from (select partner, status, count(*) as n from integration_outbox
                  where delivery_mode = p_mode group by partner, status) s
            group by partner) c), '[]'::jsonb),
    'parked', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', p.id, 'eventId', p.event_id, 'partner', p.partner, 'eventType', p.event_type,
          'source', jsonb_build_object('table', p.source_table, 'id', p.source_id, 'version', p.source_version),
          'attempts', p.attempts, 'maxAttempts', p.max_attempts, 'lastError', p.last_error,
          'parkedAt', p.updated_at, 'heldBack', integration_outbox_held_back(p.id),
          'history', coalesce((
            select jsonb_agg(jsonb_build_object('attempt', a.attempt, 'outcome', a.outcome, 'errorCode', a.error_code,
              'finishedAt', a.finished_at) order by a.attempt desc)
            from (select * from integration_delivery_attempts where outbox_id = p.id order by attempt desc limit 20) a), '[]'::jsonb)
        ) order by p.updated_at, p.id)
      from (select * from integration_outbox where delivery_mode = p_mode and status = 'dead'
            order by updated_at, id limit 100) p), '[]'::jsonb));
end;
$$;

revoke all on function public.integration_outbox_held_back(uuid),
  public.integration_outbox_withdraw_answered(uuid, text),
  public.integration_outbox_finance_answer(),
  public.integration_outbox_review(uuid, uuid, uuid, text, integer, text),
  public.integration_outbox_overview(text)
  from public, anon, authenticated;
grant execute on function public.integration_outbox_held_back(uuid),
  public.integration_outbox_withdraw_answered(uuid, text),
  public.integration_outbox_finance_answer(),
  public.integration_outbox_review(uuid, uuid, uuid, text, integer, text),
  public.integration_outbox_overview(text)
  to service_role;

commit;
