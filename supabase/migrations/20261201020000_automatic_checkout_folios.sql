begin;

-- Automatic final folios wait for the Hotel Owner's policy decision (Decisions
-- for property review). The default is off; staff can still issue the final
-- folio from the booking through the existing document path.
create table public.hotel_automation_settings(
  key text primary key check (key = 'default'),
  automatic_checkout_folio_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.hotel_automation_settings(key) values('default') on conflict(key) do nothing;
alter table public.hotel_automation_settings enable row level security;
revoke all on table public.hotel_automation_settings from anon,authenticated;

-- Use the existing document writer and numbering. An in-stay statement and
-- a checkout folio can have identical amounts while serving different uses.
do $migration$
declare
  body text;
  patched text;
  crlf constant text := chr(13)||chr(10);
  lf constant text := chr(10);
begin
  select pg_get_functiondef('public.accounting_generate_document(text,text,uuid,uuid,uuid)'::regprocedure) into body;
  -- The stored function and this migration can come from different checkouts.
  -- Normalize both before matching the multi-line SQL fragments.
  body:=replace(body, crlf, lf);
  patched:=replace(body,'  -- Lock the request key before the source', $lock$
  -- Take the reservation lock before document advisory locks. A concurrent
  -- manual issuer must not hold a document lock while waiting on the checkout
  -- transaction that also needs that lock.
  perform 1 from public.reservations r
    where r.id=case when p_document_type='folio' then p_reservation_id
      else (select p.reservation_id from public.payments p where p.id=p_payment_id) end
    for key share;

  -- Lock the request key before the source$lock$);
  if patched=body then raise exception 'CHECKOUT_DOCUMENT_LOCK_BODY_UNEXPECTED'; end if;
  body:=patched;
  patched:=replace(body,'  gross numeric;', $declaration$
  checkout_at timestamptz;
  folio_stage text;
  gross numeric;$declaration$);
  if patched=body then raise exception 'CHECKOUT_DOCUMENT_DECLARATION_UNEXPECTED'; end if;
  body:=patched;
  patched:=replace(body,
    replace($original$policy.service_charge_bp)
    into snapshot_value, gross, vat_bp, service_charge_bp$original$, crlf, lf),
    $snapshot$policy.service_charge_bp),
    case when r.status='checked_out' then r.checked_out_at end,
    case when r.status<>'checked_out' then 'in_stay'
      when i.balance=0 then 'checkout' else 'outstanding' end
    into snapshot_value, gross, vat_bp, service_charge_bp, checkout_at, folio_stage$snapshot$);
  if patched=body then raise exception 'CHECKOUT_DOCUMENT_SNAPSHOT_BODY_UNEXPECTED'; end if;
  body:=patched;
  patched:=replace(body, replace($original$
    if p_document_type = 'folio' then
      select * into existing from public.financial_documents d
        where d.reservation_id = reservation_id_value and d.document_type = 'folio'
          and (d.snapshot - 'documentNumber' - 'generatedAt') = (snapshot_value - 'documentNumber' - 'generatedAt')
        order by d.created_at, d.id limit 1;
    end if;$original$, crlf, lf), $dedup$
    if p_document_type = 'folio' then
      snapshot_value:=snapshot_value||jsonb_build_object('folioStage',folio_stage);
      select * into existing from public.financial_documents d
        where d.reservation_id=reservation_id_value and d.document_type='folio'
          and (
            (d.snapshot - 'documentNumber' - 'generatedAt') = (snapshot_value - 'documentNumber' - 'generatedAt')
            or (not (d.snapshot ? 'folioStage')
              and (checkout_at is null or d.created_at>checkout_at)
              and (d.snapshot - 'documentNumber' - 'generatedAt') = (snapshot_value - 'documentNumber' - 'generatedAt' - 'folioStage'))
          )
        order by d.created_at,d.id limit 1;
    end if;$dedup$);
  if patched=body then raise exception 'CHECKOUT_DOCUMENT_DEDUP_BODY_UNEXPECTED'; end if;
  body:=patched;
  patched:=replace(body,
    replace($original$insert into public.financial_documents(document_number, document_type, reservation_id, payment_id, snapshot, generated_by, idempotency_key)
    values (document_number_value, p_document_type, reservation_id_value, payment.id, snapshot_value, p_staff_user_id, p_idempotency_key)$original$, crlf, lf),
    $insert$insert into public.financial_documents(document_number, document_type, reservation_id, payment_id, snapshot, generated_by, idempotency_key, created_at)
    values (document_number_value, p_document_type, reservation_id_value, payment.id, snapshot_value, p_staff_user_id, p_idempotency_key,
      case when p_document_type='folio' then clock_timestamp() else now() end)$insert$);
  if patched=body then raise exception 'CHECKOUT_DOCUMENT_INSERT_BODY_UNEXPECTED'; end if;
  execute replace(patched, crlf, lf);
end
$migration$;

create function public.hotel_issue_settled_checkout_folio(p_reservation_id text,p_staff_user_id uuid)
returns text language plpgsql security definer set search_path=public as $$
declare
  departure_at timestamptz;
  document_number text;
begin
  if not exists(select 1 from hotel_automation_settings
    where key='default' and automatic_checkout_folio_enabled) then return null; end if;
  if not exists(select 1 from user_accounts where id=p_staff_user_id and active
    and account_status='active' and not coalesce(recovery_required,false)
    and role in ('front_desk','accounting')) then return null; end if;
  select checked_out_at into departure_at from reservations
    where id=p_reservation_id and status='checked_out' for no key update;
  if departure_at is null then return null; end if;
  perform 1 from invoices where reservation_id=p_reservation_id and balance=0
    and (status in ('paid','credit') or (status='unpaid' and amount=0)) for share;
  if not found then return null; end if;
  if exists(select 1 from payments where reservation_id=p_reservation_id and status='pending_verification') then
    return null;
  end if;

  begin
    document_number:=accounting_generate_document('folio',p_reservation_id,null,
      md5('automatic-checkout-folio:'||p_reservation_id||':'||extract(epoch from departure_at)::text)::uuid,
      p_staff_user_id)->>'documentNumber';
  exception
    when deadlock_detected or serialization_failure then raise;
    when others then
      -- Departure and tender remain valid. Staff can retry issuance from the
      -- booking, and the failure is traceable without logging document data.
      insert into audit_logs(user_id,action,entity_type,entity_id,after_data)
        values(p_staff_user_id,'checkout_folio_issuance_failed','reservation',p_reservation_id,
          jsonb_build_object('sqlState',sqlstate));
      return null;
  end;
  return document_number;
end
$$;
revoke all on function public.hotel_issue_settled_checkout_folio(text,uuid)
  from public,anon,authenticated,service_role;

-- Store the document reference with the departure result so an acknowledgement
-- lost after commit returns the same reference and does not issue again.
do $migration$
declare body text; patched text;
begin
  select pg_get_functiondef('public.hotel_complete_departure(text,uuid,uuid)'::regprocedure) into body;
  patched:=replace(body,
    $original$'folioState',case when folio.balance>0 then 'outstanding' else 'settled' end,'balance',folio.balance);$original$,
    $result$'folioState',case when folio.balance>0 then 'outstanding' else 'settled' end,'balance',folio.balance,
    'checkoutFolioNumber',hotel_issue_settled_checkout_folio(stay.id,p_actor));$result$);
  if patched=body then raise exception 'CHECKOUT_FOLIO_DEPARTURE_BODY_UNEXPECTED'; end if;
  execute patched;
end
$migration$;

create or replace function public.hms_collect_payment(
  p_reservation_id text,p_amount numeric,p_method text,p_reference text,p_idempotency_key uuid,
  p_staff_user_id uuid,p_allow_overpayment boolean default false)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  paid_record record;
  receipt jsonb;
  after_departure boolean;
  folio_number text;
begin
  select * into paid_record from record_staff_payment(p_reservation_id,p_amount,p_method,p_reference,
    p_idempotency_key,p_staff_user_id,p_allow_overpayment,false);
  -- On an exact payment replay, the collector may not have locked the stay.
  -- Lock a departed stay before acquiring the receipt's document locks.
  perform 1 from reservations where id=p_reservation_id and status='checked_out' for no key update;
  after_departure:=found;
  receipt:=accounting_generate_document('receipt',null,paid_record.payment_id,p_idempotency_key,p_staff_user_id);
  if after_departure and paid_record.balance=0 then
    folio_number:=hotel_issue_settled_checkout_folio(p_reservation_id,p_staff_user_id);
  end if;
  return to_jsonb(paid_record)||jsonb_build_object('receipt',receipt)
    ||case when folio_number is not null then jsonb_build_object('checkoutFolioNumber',folio_number) else '{}'::jsonb end;
end
$$;

notify pgrst,'reload schema';
commit;
