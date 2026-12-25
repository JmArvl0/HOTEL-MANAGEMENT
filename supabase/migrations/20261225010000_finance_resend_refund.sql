-- The Owner sends a refund that Finance returned back to Finance.
--
-- Before this, a returned refund could never move again: the handoff was closed, no role may pay it
-- directly, and a new exception for the same money is refused while the returned one still counts.
-- The same handoff opens again, so there is still one record and at most one payout per refund.
-- Finance's earlier answer stays in audit_logs. Adds three columns and one function, replaces the
-- protect trigger function, and changes no rows.
begin;

alter table public.finance_handoffs
  add column resent_count integer not null default 0 check (resent_count >= 0),
  add column resent_at timestamptz,
  -- Hotel-only note. It is not copied to the message for Finance.
  add column resent_note text;

-- Same as 20261209010000, except that a returned refund may open again when it is counted as a resend.
create or replace function public.finance_handoff_protect() returns trigger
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
  if old.kind = 'refund_request' and old.status = 'rejected' and new.status = 'ready_for_finance'
     and new.resent_count = old.resent_count + 1 then
    return new;
  end if;
  if new.resent_count is distinct from old.resent_count then raise exception 'FINANCE_HANDOFF_IMMUTABLE'; end if;
  if old.status in ('paid','rejected') and new is distinct from old then
    raise exception 'FINANCE_HANDOFF_CLOSED';
  end if;
  if old.status = 'accepted' and new.status = 'ready_for_finance' then
    raise exception 'FINANCE_HANDOFF_CLOSED';
  end if;
  return new;
end;
$$;

create function public.finance_resend_refund(
  p_handoff_id uuid, p_note text, p_idempotency_key uuid, p_actor uuid
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  h finance_handoffs%rowtype;
  rr refund_requests%rowtype;
  previous finance_handoff_decisions%rowtype;
  before jsonb;
  note text := nullif(btrim(coalesce(p_note, '')), '');
  available numeric;
begin
  perform hotel_actor(p_actor, array['owner']);
  if p_idempotency_key is null then raise exception 'IDEMPOTENCY_REQUIRED'; end if;
  if note is null or length(note) not between 3 and 500 then raise exception 'FINANCE_RESEND_NOTE_REQUIRED'; end if;
  perform pg_advisory_xact_lock(hashtextextended('finance-handoff:' || p_idempotency_key::text, 0));

  select * into previous from finance_handoff_decisions where idempotency_key = p_idempotency_key;
  if found then
    if previous.handoff_id is distinct from p_handoff_id or previous.status <> 'resent' then
      raise exception 'IDEMPOTENCY_CONFLICT';
    end if;
    select * into h from finance_handoffs where id = p_handoff_id;
    return to_jsonb(h);
  end if;

  -- Same lock order as finance_record_handoff_outcome.
  perform hotel_lock_operating_day();
  select * into h from finance_handoffs where id = p_handoff_id;
  if not found then raise exception 'FINANCE_HANDOFF_NOT_FOUND'; end if;
  if h.kind <> 'refund_request' then raise exception 'FINANCE_RESEND_REFUND_ONLY'; end if;
  select * into rr from refund_requests where id = h.source_id::uuid;
  perform 1 from reservations where id = rr.reservation_id for update;
  perform 1 from invoices where id = rr.invoice_id for update;
  select * into rr from refund_requests where id = rr.id for update;
  select * into h from finance_handoffs where id = p_handoff_id for update;

  if h.status <> 'rejected' then raise exception 'FINANCE_RESEND_NOT_RETURNED'; end if;
  if rr.status <> 'pending' then raise exception 'REFUND_NOT_PENDING'; end if;
  if exists (select 1 from integration_outbox where partner = 'finance' and delivery_mode = 'live'
      and source_table = 'finance_handoffs' and source_id = h.id::text and status = 'delivering' and lease_until > now()) then
    raise exception 'FINANCE_HANDOFF_SENDING';
  end if;
  -- What the guest paid, less refunds already paid or still with Finance for the same bill.
  select coalesce(sum(case when purpose = 'refund' then -amount else amount end), 0) into available
  from payments where invoice_id = rr.invoice_id and status = 'paid';
  select available - coalesce(sum(other.eligible_amount), 0) into available
  from refund_requests other
  join finance_handoffs sent on sent.kind = 'refund_request' and sent.source_id = other.id::text
  where other.invoice_id = rr.invoice_id and other.id <> rr.id and other.status = 'pending'
    and sent.status in ('ready_for_finance','accepted');
  if rr.eligible_amount > available then raise exception 'FINANCE_RESEND_ALREADY_COVERED'; end if;

  before := jsonb_build_object('status', h.status, 'reference', h.finance_reference, 'note', h.decision_note, 'decidedAt', h.decided_at);
  update finance_handoffs set status = 'ready_for_finance', resent_count = resent_count + 1, resent_at = now(), resent_note = note,
    finance_reference = null, decision_note = null, decided_by = null, decided_via = null, decided_at = null
  where id = h.id returning * into h;
  -- A new version of the same message. Its content is the unchanged refund record.
  perform integration_outbox_enqueue('finance', 'finance_handoff.' || h.kind, 1, 'finance_handoffs', h.id::text,
    h.resent_count + 1, h.resent_at,
    jsonb_build_object('handoffId', h.id, 'kind', h.kind, 'sourceId', h.source_id, 'businessDate', h.business_date,
      'amountMinor', h.amount_centavos, 'currency', h.currency, 'details', h.payload), null, null, 'live');
  insert into finance_handoff_decisions(idempotency_key, handoff_id, status, finance_reference, channel)
  values (p_idempotency_key, h.id, 'resent', null, 'owner');
  insert into audit_logs(user_id, action, entity_type, entity_id, before_data, after_data)
  values (p_actor, 'finance_handoff_resent', 'finance_handoff', h.id::text, before,
    jsonb_build_object('status', h.status, 'refundRequestId', rr.id, 'resentCount', h.resent_count, 'reason', note));
  return to_jsonb(h);
end;
$$;
revoke all on function public.finance_resend_refund(uuid, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.finance_resend_refund(uuid, text, uuid, uuid) to service_role;

commit;
