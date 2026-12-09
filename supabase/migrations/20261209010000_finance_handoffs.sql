-- Finance-ready handoff records (local; not applied to any database yet).
--
-- Accounting belongs to a separate Finance subsystem that is not ready to
-- integrate. The hotel never waits on it and makes no outbound calls: each
-- finance-relevant event writes one idempotent row here inside the same
-- transaction that created the event. The Owner records Finance's outcome
-- until Finance can post it through the token-guarded inbound route.
--
-- Events captured by triggers (so every existing writer is covered without
-- rewriting its RPC body):
--   refund_request  refund_requests insert (cancel_reservation,
--                   mark_reservation_no_show settlement, approved refund
--                   exceptions)
--   cash_shift      cash_shifts open -> closed
--   operating_day   hotel_night_audits insert (night audit close)
begin;

create table public.finance_handoffs (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('refund_request','cash_shift','operating_day')),
  source_id text not null,
  business_date date not null,
  amount_centavos bigint not null,
  currency text not null default 'PHP' check (currency ~ '^[A-Z]{3}$'),
  -- Operational facts only: never guest names, emails, phones or addresses.
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'ready_for_finance'
    check (status in ('ready_for_finance','accepted','paid','rejected')),
  finance_reference text,
  decision_note text,
  decided_by uuid references public.user_accounts(id) on delete set null,
  decided_via text check (decided_via in ('owner','finance','hotel_refund')),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  constraint finance_handoffs_source_unique unique (kind, source_id),
  constraint finance_handoffs_paid_refund_only check (status <> 'paid' or kind = 'refund_request')
);
create index finance_handoffs_open_idx on public.finance_handoffs (status, created_at desc)
  where status in ('ready_for_finance','accepted');

-- One row per outcome attempt key, so a retry returns the original decision.
create table public.finance_handoff_decisions (
  idempotency_key uuid primary key,
  handoff_id uuid not null references public.finance_handoffs(id) on delete restrict,
  status text not null,
  finance_reference text,
  channel text not null,
  created_at timestamptz not null default now()
);

alter table public.finance_handoffs enable row level security;
alter table public.finance_handoff_decisions enable row level security;
revoke all on public.finance_handoffs, public.finance_handoff_decisions from public, anon, authenticated;
grant select on public.finance_handoffs to service_role;
revoke all on public.finance_handoff_decisions from service_role;

-- The recorded event never changes; only the Finance outcome moves forward.
create function public.finance_handoff_protect() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then raise exception 'FINANCE_HANDOFF_IMMUTABLE'; end if;
  if new.kind is distinct from old.kind or new.source_id is distinct from old.source_id
     or new.business_date is distinct from old.business_date
     or new.amount_centavos is distinct from old.amount_centavos
     or new.currency is distinct from old.currency or new.payload is distinct from old.payload
     or new.created_at is distinct from old.created_at then
    raise exception 'FINANCE_HANDOFF_IMMUTABLE';
  end if;
  if old.status in ('paid','rejected') and new is distinct from old then
    raise exception 'FINANCE_HANDOFF_CLOSED';
  end if;
  if old.status = 'accepted' and new.status = 'ready_for_finance' then
    raise exception 'FINANCE_HANDOFF_CLOSED';
  end if;
  return new;
end;
$$;
create trigger finance_handoffs_protect before update or delete on public.finance_handoffs
  for each row execute function public.finance_handoff_protect();

create function public.finance_business_date() returns date
language sql stable security definer set search_path = public as $$
  select coalesce((select operating_date from hotel_operational_policies where key = 'default'), hotel_today());
$$;

create function public.finance_refund_handoff_payload(p_refund public.refund_requests) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'refundRequestId', p_refund.id,
    'reservationId', p_refund.reservation_id,
    'confirmationNumber', r.confirmation_number,
    'reservationStatus', r.status,
    'invoiceId', p_refund.invoice_id,
    'eligibleAmount', p_refund.eligible_amount,
    'paidDeposit', p_refund.paid_deposit,
    'refundBasisPoints', p_refund.refund_basis_points,
    'policyBasis', case when p_refund.exception_approval_id is null then 'within_policy' else 'approved_exception' end,
    'exceptionApprovalId', p_refund.exception_approval_id,
    'normalPolicyAmount', p_refund.normal_policy_amount,
    'requestedAt', p_refund.created_at)
  from reservations r where r.id = p_refund.reservation_id;
$$;

create function public.finance_handoff_from_refund() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'pending' and new.eligible_amount > 0 then
      insert into finance_handoffs(kind, source_id, business_date, amount_centavos, payload)
      values ('refund_request', new.id::text, finance_business_date(),
        round(new.eligible_amount * 100)::bigint, finance_refund_handoff_payload(new))
      on conflict (kind, source_id) do nothing;
    end if;
  elsif new.status = 'processed' and old.status is distinct from 'processed' then
    -- The hotel paid it through process_refund outside the Owner stand-in
    -- (that path marks the handoff paid first, so it no longer matches here).
    -- The payout replaces any earlier Finance acceptance as the decision.
    update finance_handoffs set status = 'paid',
      finance_reference = new.reference,
      decided_by = new.processed_by,
      decided_via = 'hotel_refund',
      decided_at = now()
    where kind = 'refund_request' and source_id = new.id::text
      and status in ('ready_for_finance','accepted');
  end if;
  return null;
end;
$$;
create trigger finance_handoff_refund after insert or update of status on public.refund_requests
  for each row execute function public.finance_handoff_from_refund();

create function public.finance_handoff_from_cash_shift() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'closed' and old.status = 'open' then
    insert into finance_handoffs(kind, source_id, business_date, amount_centavos, payload)
    values ('cash_shift', new.id::text, finance_business_date(),
      round(coalesce(new.actual_cash, 0) * 100)::bigint,
      jsonb_build_object('cashShiftId', new.id, 'location', new.location,
        'staffUserId', new.staff_user_id, 'openedAt', new.opened_at, 'closedAt', new.closed_at,
        'openingAmount', new.opening_amount, 'expectedCash', new.expected_cash,
        'actualCash', new.actual_cash, 'variance', new.variance))
    on conflict (kind, source_id) do nothing;
  end if;
  return null;
end;
$$;
create trigger finance_handoff_cash_shift after update of status on public.cash_shifts
  for each row execute function public.finance_handoff_from_cash_shift();

create function public.finance_handoff_from_night_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into finance_handoffs(kind, source_id, business_date, amount_centavos, payload)
  values ('operating_day', new.business_date::text, new.business_date,
    round(coalesce((new.snapshot->>'netReceipts')::numeric, 0) * 100)::bigint,
    jsonb_build_object('businessDate', new.business_date, 'closedAt', new.closed_at,
      'closedBy', new.closed_by, 'metrics', coalesce(new.snapshot, '{}'::jsonb)))
  on conflict (kind, source_id) do nothing;
  return null;
end;
$$;
create trigger finance_handoff_night_audit after insert on public.hotel_night_audits
  for each row execute function public.finance_handoff_from_night_audit();

-- Pending refunds that already exist become visible to the Owner stand-in.
-- Historical drawers and closed days are not backfilled.
insert into public.finance_handoffs(kind, source_id, business_date, amount_centavos, payload)
select 'refund_request', rr.id::text, coalesce(rr.created_at::date, public.finance_business_date()),
  round(rr.eligible_amount * 100)::bigint, public.finance_refund_handoff_payload(rr)
from public.refund_requests rr
where rr.status = 'pending' and rr.eligible_amount > 0
on conflict (kind, source_id) do nothing;

-- One outcome RPC for both channels. 'owner' is the stand-in used today;
-- 'finance' is the future inbound route (no hotel user, cannot pay out).
create function public.finance_record_handoff_outcome(
  p_handoff_id uuid, p_status text, p_reference text, p_note text,
  p_idempotency_key uuid, p_actor uuid, p_channel text default 'owner'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  h finance_handoffs%rowtype;
  rr refund_requests%rowtype;
  previous finance_handoff_decisions%rowtype;
  reference text := nullif(btrim(coalesce(p_reference, '')), '');
  note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if p_channel = 'owner' then
    perform hotel_actor(p_actor, array['owner']);
  elsif p_channel = 'finance' then
    if p_actor is not null then raise exception 'FINANCE_CHANNEL_INVALID'; end if;
  else
    raise exception 'FINANCE_CHANNEL_INVALID';
  end if;
  if p_idempotency_key is null then raise exception 'IDEMPOTENCY_REQUIRED'; end if;
  perform pg_advisory_xact_lock(hashtextextended('finance-handoff:' || p_idempotency_key::text, 0));

  select * into previous from finance_handoff_decisions where idempotency_key = p_idempotency_key;
  if found then
    if previous.handoff_id is distinct from p_handoff_id or previous.status is distinct from p_status
       or previous.finance_reference is distinct from reference or previous.channel is distinct from p_channel then
      raise exception 'IDEMPOTENCY_CONFLICT';
    end if;
    select * into h from finance_handoffs where id = p_handoff_id;
    return to_jsonb(h);
  end if;

  if p_status not in ('accepted','paid','rejected') then raise exception 'FINANCE_STATUS_INVALID'; end if;
  if reference is not null and length(reference) > 120 then raise exception 'FINANCE_REFERENCE_INVALID'; end if;
  if note is not null and length(note) > 500 then raise exception 'FINANCE_NOTE_INVALID'; end if;

  -- Refund payout follows process_refund's lock order: operating day,
  -- reservation, invoice, refund request; only then the handoff row.
  perform hotel_lock_operating_day();
  select * into h from finance_handoffs where id = p_handoff_id;
  if not found then raise exception 'FINANCE_HANDOFF_NOT_FOUND'; end if;
  if h.kind = 'refund_request' then
    select * into rr from refund_requests where id = h.source_id::uuid;
    perform 1 from reservations where id = rr.reservation_id for update;
    perform 1 from invoices where id = rr.invoice_id for update;
    perform 1 from refund_requests where id = rr.id for update;
  end if;
  select * into h from finance_handoffs where id = p_handoff_id for update;

  if h.status in ('paid','rejected') or (h.status = 'accepted' and p_status = 'accepted') then
    raise exception 'FINANCE_HANDOFF_CLOSED';
  end if;
  if p_status = 'paid' then
    if h.kind <> 'refund_request' then raise exception 'FINANCE_STATUS_INVALID'; end if;
    -- A payout posts to the folio and needs an accountable hotel user.
    if p_channel <> 'owner' then raise exception 'FINANCE_PAYOUT_REQUIRES_OWNER'; end if;
    if reference is null or length(reference) < 2 then raise exception 'FINANCE_REFERENCE_REQUIRED'; end if;
  elsif p_status = 'rejected' and (note is null or length(note) < 3) then
    raise exception 'FINANCE_NOTE_REQUIRED';
  end if;

  -- Record the outcome first so the refund trigger below sees a closed
  -- handoff and leaves it alone; any failure rolls both back together.
  update finance_handoffs set status = p_status,
    finance_reference = coalesce(reference, finance_reference),
    decision_note = coalesce(note, decision_note),
    decided_by = p_actor, decided_via = p_channel, decided_at = now()
  where id = h.id
  returning * into h;
  if p_status = 'paid' then
    -- Exactly the existing settlement path: payment row, refund attempt,
    -- refund request, folio and reservation payment status.
    perform * from process_refund(rr.id, p_actor, reference, 'noncash', null);
  end if;
  insert into finance_handoff_decisions(idempotency_key, handoff_id, status, finance_reference, channel)
  values (p_idempotency_key, h.id, p_status, reference, p_channel);
  insert into audit_logs(user_id, action, entity_type, entity_id, before_data, after_data)
  values (p_actor, 'finance_handoff_outcome', 'finance_handoff', h.id::text,
    jsonb_build_object('kind', h.kind, 'sourceId', h.source_id),
    jsonb_build_object('status', p_status, 'reference', reference, 'note', note, 'channel', p_channel));
  return to_jsonb(h);
end;
$$;

revoke all on function public.finance_handoff_protect(), public.finance_business_date(),
  public.finance_refund_handoff_payload(public.refund_requests), public.finance_handoff_from_refund(),
  public.finance_handoff_from_cash_shift(), public.finance_handoff_from_night_audit(),
  public.finance_record_handoff_outcome(uuid, text, text, text, uuid, uuid, text)
  from public, anon, authenticated;
revoke all on function public.finance_handoff_protect(), public.finance_business_date(),
  public.finance_refund_handoff_payload(public.refund_requests), public.finance_handoff_from_refund(),
  public.finance_handoff_from_cash_shift(), public.finance_handoff_from_night_audit()
  from service_role;
grant execute on function public.finance_record_handoff_outcome(uuid, text, text, text, uuid, uuid, text) to service_role;

commit;
