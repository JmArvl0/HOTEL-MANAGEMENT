-- Retire the Accounting role (local; not applied to any database yet).
--
-- Real accounting belongs to the separate Finance subsystem; the hotel only
-- hands records to it through finance_handoffs (20261209010000). Accounting's
-- hotel-side duties move as follows:
--
-- * Front Desk keeps cashiering: payments, receipts and folio statements, and
--   its own cash drawer.
-- * The designated day-close Manager (primary or backup on
--   hotel_operational_policies) makes folio charge corrections, reversals and
--   adjustments up to manager_correction_limit per correction (default
--   PHP 5,000, Owner-editable), accepts overpayments, closes an abandoned
--   drawer, reviews and reconciles cash drawer variances, and activates and
--   closes the operating day.
-- * The Owner can do all of that with no limit, sets hotel fees, resolves
--   Xendit gateway exceptions, reconciles payment periods and records Finance
--   refund outcomes.
-- * System Admin has no hotel financial authority: it keeps accounts, security
--   and system health only.
-- * Refund payouts stay with Finance through finance_handoffs.
--
-- The 'accounting' value stays in the role check constraint and in historical
-- rows so old records remain readable; it is no longer accepted by any action
-- RPC and can no longer be assigned to an account.
--
-- Every function below is a full create-or-replace body taken from the latest
-- definition in the repository migrations; only the role checks change.
begin;

alter table public.hotel_operational_policies
  add column if not exists manager_correction_limit numeric(12,2) not null default 5000,
  add column if not exists manager_correction_limit_version integer not null default 1;
do $$begin
  alter table public.hotel_operational_policies add constraint hotel_policy_manager_correction_limit_check
    check (manager_correction_limit >= 0 and manager_correction_limit <= 10000000);
exception when duplicate_object then null; end$$;
do $$begin
  alter table public.hotel_operational_policies add constraint hotel_policy_manager_correction_limit_version_check
    check (manager_correction_limit_version > 0);
exception when duplicate_object then null; end$$;

-- ---------------------------------------------------------------------------
-- Shared authority helpers
-- ---------------------------------------------------------------------------

-- Returns the actor's role when they hold hotel financial authority: the Owner
-- or a designated day-close Manager. A Manager
-- who is not designated gets a distinct code so the screen can explain it.
create or replace function public.hotel_financial_actor(p_actor uuid, p_forbidden text)
returns text language plpgsql stable security definer set search_path=public as $$
declare actor text; designated boolean;
begin
  select u.role, u.id in (p.day_close_primary_id, p.day_close_backup_id)
    into actor, designated
    from user_accounts u cross join hotel_operational_policies p
    where p.key='default' and u.id=p_actor and u.active and u.account_status='active'
      and not coalesce(u.recovery_required,false);
  if actor = 'owner' then return actor; end if;
  if actor = 'manager' then
    if coalesce(designated,false) then return actor; end if;
    raise exception 'FINANCIAL_MANAGER_NOT_DESIGNATED';
  end if;
  raise exception '%', coalesce(nullif(p_forbidden,''),'FINANCIAL_ACTION_FORBIDDEN');
end $$;

-- A Manager correction above the Owner's limit is refused; the Owner has no limit.
create or replace function public.hotel_assert_correction_limit(p_role text, p_amount numeric)
returns void language plpgsql stable security definer set search_path=public as $$
declare v_limit numeric;
begin
  if p_role is distinct from 'manager' then return; end if;
  select manager_correction_limit into strict v_limit from hotel_operational_policies where key='default';
  if round(coalesce(p_amount,0),2) > v_limit then
    raise exception 'MANAGER_CORRECTION_LIMIT_EXCEEDED limit=%', to_char(v_limit,'FM999999990.00');
  end if;
end $$;

create or replace function public.hotel_manager_correction_limit(p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare p hotel_operational_policies%rowtype;
begin
  perform hotel_actor(p_actor,array['owner','manager']);
  select * into strict p from hotel_operational_policies where key='default';
  return jsonb_build_object('limit',p.manager_correction_limit,'version',p.manager_correction_limit_version);
end $$;

create or replace function public.hotel_set_manager_correction_limit(p_actor uuid, p_limit numeric, p_version integer, p_reason text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare p hotel_operational_policies%rowtype;
begin
  perform hotel_actor(p_actor,array['owner']);
  if coalesce(length(btrim(p_reason)),0) not between 3 and 500 then raise exception 'POLICY_REASON_REQUIRED'; end if;
  if p_limit is null or p_limit < 0 or p_limit > 10000000 or round(p_limit,2) <> p_limit then
    raise exception 'INVALID_CORRECTION_LIMIT';
  end if;
  select * into strict p from hotel_operational_policies where key='default' for update;
  if p.manager_correction_limit_version is distinct from p_version then raise exception 'STALE_VERSION'; end if;
  if p.manager_correction_limit = p_limit then return hotel_manager_correction_limit(p_actor); end if;
  update hotel_operational_policies set manager_correction_limit=p_limit,
    manager_correction_limit_version=manager_correction_limit_version+1, updated_at=now()
    where key='default';
  insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)
  values(p_actor,'manager_correction_limit_update','hotel_policy','default',
    jsonb_build_object('limit',p.manager_correction_limit,'version',p.manager_correction_limit_version),
    jsonb_build_object('limit',p_limit,'version',p.manager_correction_limit_version+1,'reason',btrim(p_reason)));
  return hotel_manager_correction_limit(p_actor);
end $$;

revoke all on function public.hotel_financial_actor(uuid,text),
  public.hotel_assert_correction_limit(text,numeric),
  public.hotel_manager_correction_limit(uuid),
  public.hotel_set_manager_correction_limit(uuid,numeric,integer,text)
  from public, anon, authenticated;
grant execute on function public.hotel_manager_correction_limit(uuid),
  public.hotel_set_manager_correction_limit(uuid,numeric,integer,text) to service_role;
revoke all on function public.hotel_financial_actor(uuid,text),
  public.hotel_assert_correction_limit(text,numeric) from service_role;

alter table public.cash_count_drafts drop constraint if exists cash_count_drafts_actor_role_check;
alter table public.cash_count_drafts add constraint cash_count_drafts_actor_role_check
  check (actor_role in ('front_desk','manager','owner','accounting'));

-- ---------------------------------------------------------------------------
-- Folio corrections: Manager (within the limit) and Owner
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.accounting_record_adjustment(p_reservation_id text, p_transaction_type text, p_direction text, p_amount numeric, p_reason text, p_idempotency_key uuid, p_staff_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text;r reservations%rowtype;i invoices%rowtype;existing financial_adjustments%rowtype;v_aid uuid;v_amount numeric;begin
 perform public.hotel_lock_operating_day();
 actor:=hotel_financial_actor(p_staff_user_id,'ADJUSTMENT_FORBIDDEN');
 select * into existing from financial_adjustments where idempotency_key=p_idempotency_key;
 if found then select * into i from invoices where id=existing.invoice_id;return jsonb_build_object('adjustmentId',existing.id,'folioAmount',i.amount,'folioBalance',i.balance,'folioStatus',i.status,'folioCredit',i.credit_balance);end if;
 if p_transaction_type not in('adjustment','credit','write_off')then raise exception'UNSUPPORTED_ADJUSTMENT_TYPE';end if;
 if p_direction not in('debit','credit')then raise exception'UNSUPPORTED_ADJUSTMENT_DIRECTION';end if;
 if p_transaction_type in('credit','write_off')and p_direction<>'credit'then raise exception'UNSUPPORTED_ADJUSTMENT_DIRECTION';end if;
 if nullif(trim(p_reason),'')is null then raise exception'ADJUSTMENT_REASON_REQUIRED';end if;
 v_amount:=round(p_amount,2);if v_amount<=0 then raise exception'INVALID_ADJUSTMENT_AMOUNT';end if;
 perform hotel_assert_correction_limit(actor,v_amount);
 select * into r from reservations where id=p_reservation_id for update;if not found then raise exception'RESERVATION_NOT_FOUND';end if;
 select * into i from invoices where reservation_id=r.id for update;if not found then raise exception'FOLIO_NOT_FOUND';end if;
 if i.status='cancelled'then raise exception'FOLIO_CLOSED';end if;
 if p_direction='credit'and v_amount>round(i.amount,2)then raise exception'ADJUSTMENT_EXCEEDS_FOLIO';end if;
 if p_transaction_type='write_off'and v_amount>round(i.balance,2)then raise exception'WRITE_OFF_EXCEEDS_BALANCE';end if;
 insert into financial_adjustments(invoice_id,reservation_id,transaction_type,direction,amount,reason,created_by,idempotency_key)
 values(i.id,r.id,p_transaction_type,p_direction,v_amount,trim(p_reason),p_staff_user_id,p_idempotency_key)returning id into v_aid;
 update invoices set amount=greatest(round(i.amount+case when p_direction='debit'then v_amount else-v_amount end,2),0)where id=i.id;
 select * into i from sync_invoice_financials(i.id);
 insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)values(p_staff_user_id,'record_financial_adjustment','invoice',i.id,jsonb_build_object('folioAmount',round(i.amount+case when p_direction='debit'then-v_amount else v_amount end,2)),jsonb_build_object('adjustmentId',v_aid,'transactionType',p_transaction_type,'direction',p_direction,'amount',v_amount,'reason',trim(p_reason),'folioAmount',i.amount,'folioBalance',i.balance));
 return jsonb_build_object('adjustmentId',v_aid,'transactionType',p_transaction_type,'direction',p_direction,'amount',v_amount,'folioAmount',i.amount,'folioBalance',i.balance,'folioStatus',i.status,'folioCredit',i.credit_balance);end$function$;

CREATE OR REPLACE FUNCTION public.accounting_reverse_charge(p_charge_id uuid, p_amount numeric, p_reason text, p_idempotency_key uuid, p_staff_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text;c folio_charges%rowtype;i invoices%rowtype;existing financial_adjustments%rowtype;v_reversed numeric;v_amount numeric;v_aid uuid;v_status text;begin
 perform public.hotel_lock_operating_day();
 actor:=hotel_financial_actor(p_staff_user_id,'CHARGE_REVERSAL_FORBIDDEN');
 select * into existing from financial_adjustments where idempotency_key=p_idempotency_key;
 if found then select * into i from invoices where id=existing.invoice_id;select status into v_status from folio_charges where id=existing.source_charge_id;
  return jsonb_build_object('adjustmentId',existing.id,'chargeStatus',v_status,'folioAmount',i.amount,'folioBalance',i.balance,'folioStatus',i.status);end if;
 if nullif(trim(p_reason),'')is null then raise exception'REVERSAL_REASON_REQUIRED';end if;
 select * into c from folio_charges where id=p_charge_id for update;if not found then raise exception'CHARGE_NOT_FOUND';end if;
 select coalesce(sum(amount),0)into v_reversed from financial_adjustments where source_charge_id=c.id and transaction_type='reversal';
 v_amount:=round(coalesce(nullif(p_amount,0),round(c.amount-v_reversed,2)),2);
 if v_amount<=0 or v_amount>round(c.amount-v_reversed,2)then raise exception'REVERSAL_EXCEEDS_CHARGE';end if;
 perform hotel_assert_correction_limit(actor,v_amount);
 select * into i from invoices where id=c.invoice_id for update;if not found then raise exception'FOLIO_NOT_FOUND';end if;
 insert into financial_adjustments(invoice_id,reservation_id,transaction_type,direction,amount,reason,source_charge_id,created_by,idempotency_key)
 values(i.id,c.reservation_id,'reversal','credit',v_amount,trim(p_reason),c.id,p_staff_user_id,p_idempotency_key)returning id into v_aid;
 v_status:=case when round(v_reversed+v_amount,2)>=round(c.amount,2)then'reversed'else'partially_reversed'end;
 update folio_charges set status=v_status where id=c.id;
 update invoices set amount=greatest(round(i.amount-v_amount,2),0)where id=i.id;select * into i from sync_invoice_financials(i.id);
 insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)values(p_staff_user_id,'reverse_folio_charge','folio_charge',c.id::text,jsonb_build_object('chargeAmount',c.amount,'alreadyReversed',v_reversed,'chargeStatus',c.status),jsonb_build_object('adjustmentId',v_aid,'reversedAmount',v_amount,'chargeStatus',v_status,'reason',trim(p_reason)));
 return jsonb_build_object('adjustmentId',v_aid,'chargeStatus',v_status,'reversedAmount',v_amount,'folioAmount',i.amount,'folioBalance',i.balance,'folioStatus',i.status,'folioCredit',i.credit_balance);end$function$;

CREATE OR REPLACE FUNCTION public.accounting_execute_manager_financial_approval(p_approval_id uuid, p_staff_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text;a manager_approval_requests%rowtype;i invoices%rowtype;amount numeric;result jsonb;adjustment_id uuid;begin
 perform public.hotel_lock_operating_day();
actor:=hotel_financial_actor(p_staff_user_id,'ACCOUNTING_EXECUTION_FORBIDDEN');
select * into a from manager_approval_requests where id=p_approval_id for update;if not found or a.status<>'approved'or a.execution_status<>'awaiting_execution'or a.request_type<>'guest_compensation'then raise exception'APPROVAL_NOT_EXECUTABLE';end if;
select * into i from invoices where reservation_id=a.reservation_id for update;if not found then raise exception'FOLIO_NOT_FOUND';end if;amount:=coalesce((a.requested_action->>'amount')::numeric,0);if amount<=0 or amount>i.amount then raise exception'COMPENSATION_EXCEEDS_FOLIO';end if;
result:=accounting_record_adjustment(a.reservation_id,'credit','credit',amount,'Manager-approved service recovery: '||a.reason,a.id,p_staff_user_id);adjustment_id:=(result->>'adjustmentId')::uuid;
update financial_adjustments set manager_approval_id=a.id where id=adjustment_id and manager_approval_id is null;update manager_approval_requests set execution_status='executed',executed_by=p_staff_user_id,executed_at=now(),version=version+1,updated_at=now()where id=a.id;
insert into audit_logs(user_id,action,entity_type,entity_id,after_data)values(p_staff_user_id,'execute_manager_financial_approval','manager_approval',a.id::text,jsonb_build_object('adjustmentId',adjustment_id,'amount',amount,'reservationId',a.reservation_id));return result||jsonb_build_object('status','executed','approvalId',a.id);end$function$;


-- ---------------------------------------------------------------------------
-- Overpayment acceptance and receipts
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.record_staff_payment(p_reservation_id text, p_amount numeric, p_method text, p_reference text, p_idempotency_key uuid, p_staff_user_id uuid, p_allow_overpayment boolean DEFAULT false, p_allow_unattributed_cash boolean DEFAULT false)
 RETURNS TABLE(payment_id uuid, paid numeric, balance numeric, payment_status text, folio_credit numeric, reference text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text;r reservations%rowtype;i invoices%rowtype;existing payments%rowtype;v_pid uuid;v_shift uuid;v_ref text;begin
 perform public.hotel_lock_operating_day();
 select role into actor from user_accounts where id=p_staff_user_id and active;
 if actor is null or actor not in('front_desk','manager','owner')then raise exception'PAYMENT_COLLECTION_FORBIDDEN';end if;
 -- Accepting an overpayment is a Manager/Owner decision; Front Desk collects the exact balance.
 if p_allow_overpayment then actor:=hotel_financial_actor(p_staff_user_id,'OVERPAYMENT_FORBIDDEN');
 elsif actor<>'front_desk' then raise exception'PAYMENT_COLLECTION_FORBIDDEN';end if;
 if p_idempotency_key is null then raise exception 'INVALID_PAYMENT_DETAILS'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text,0));
 if lower(trim(p_method))='cash' then perform pg_advisory_xact_lock(hashtextextended('cash_shift_open',0)); end if;
 if p_amount is null or round(p_amount,2)<=0 then raise exception'INVALID_PAYMENT_AMOUNT';end if;
 if nullif(trim(p_method),'')is null or(lower(trim(p_method))<>'cash'and nullif(trim(p_reference),'')is null)then raise exception'INVALID_PAYMENT_DETAILS';end if;
 select * into existing from payments where idempotency_key=p_idempotency_key;if found then if existing.reservation_id<>p_reservation_id or existing.amount<>round(p_amount,2) or existing.received_by<>p_staff_user_id or lower(existing.method)<>lower(trim(p_method)) then raise exception 'IDEMPOTENCY_CONFLICT'; end if; select * into i from invoices where id=existing.invoice_id;return query select existing.id,i.paid,i.balance,i.status,i.credit_balance,existing.reference;return;end if;
 select * into r from reservations where id=p_reservation_id for update;if not found or (r.status not in('confirmed','checked_in')
      and not (r.status in('cancelled','no_show') and exists(select 1 from invoices where reservation_id=r.id and terminal_settlement is not null))
      and not (r.status='checked_out' and exists (
        select 1 from manager_approval_requests checkout_approval where checkout_approval.reservation_id=r.id
          and checkout_approval.request_type='checkout_exception'
          and checkout_approval.status='approved' and checkout_approval.execution_status='executed'
      )))then raise exception'RESERVATION_NOT_PAYMENT_READY';end if;
 select * into i from invoices where reservation_id=r.id for update;if not found then raise exception'FOLIO_NOT_FOUND';end if;
 if r.status='checked_out' and coalesce(i.balance,0)<=0 then raise exception 'RESERVATION_NOT_PAYMENT_READY'; end if;
 if round(p_amount,2)>round(i.balance,2)and (not p_allow_overpayment or r.status='checked_out') then raise exception'PAYMENT_EXCEEDS_BALANCE';end if;
 if lower(trim(p_method))='cash'then
  select cs.id into v_shift from cash_shifts cs where cs.status='open' order by cs.opened_at asc limit 1 for update;
  if v_shift is null then raise exception'CASH_SHIFT_REQUIRED';end if;
  v_ref:='CASH-'||to_char(clock_timestamp(),'YYMMDD')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
 end if;
 insert into payments(invoice_id,reservation_id,amount,currency,method,reference,purpose,status,idempotency_key,received_by,verified_at,cash_shift_id)
 values(i.id,r.id,round(p_amount,2),'PHP',trim(p_method),coalesce(v_ref,trim(p_reference)),'stay_payment','paid',p_idempotency_key,p_staff_user_id,now(),v_shift)returning id into v_pid;
 select * into i from sync_invoice_financials(i.id);
 insert into audit_logs(user_id,action,entity_type,entity_id,after_data)values(p_staff_user_id,'collect_payment','payment',v_pid::text,jsonb_build_object('reservationId',r.id,'amount',round(p_amount,2),'method',trim(p_method),'reference',coalesce(v_ref,trim(p_reference)),'cashShiftId',v_shift,'unattributedCash',v_shift is null,'creditBalance',i.credit_balance));
 return query select v_pid,i.paid,i.balance,i.status,i.credit_balance,coalesce(v_ref,trim(p_reference));end$function$;

CREATE OR REPLACE FUNCTION public.accounting_generate_document(p_document_type text, p_reservation_id text, p_payment_id uuid, p_idempotency_key uuid, p_staff_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  actor text;
  existing public.financial_documents%rowtype;
  payment public.payments%rowtype;
  reservation_id_value text;
  document_number_value text;
  snapshot_value jsonb;
  document_id_value uuid;

  checkout_at timestamptz;
  folio_stage text;
  gross numeric;
  vat_bp integer;
  service_charge_bp integer;
  net numeric;
  service_charge numeric;
  vat numeric;
begin
  select u.role into actor from public.user_accounts u where u.id = p_staff_user_id and u.active;
  -- Front Desk issues receipts and folios. A Manager or Owner who accepted an
  -- overpayment receives the receipt for the payment they recorded.
  if actor is null or not (actor = 'front_desk' or (actor in ('manager', 'owner') and p_document_type = 'receipt'
    and exists (select 1 from public.payments p where p.id = p_payment_id and p.received_by = p_staff_user_id))) then
    raise exception 'DOCUMENT_FORBIDDEN';
  end if;
  if p_document_type is null or p_document_type not in ('receipt', 'folio') then raise exception 'UNSUPPORTED_DOCUMENT_TYPE'; end if;
  if p_idempotency_key is null then raise exception 'IDEMPOTENCY_KEY_REQUIRED'; end if;


  -- Take the reservation lock before document advisory locks. A concurrent
  -- manual issuer must not hold a document lock while waiting on the checkout
  -- transaction that also needs that lock.
  perform 1 from public.reservations r
    where r.id=case when p_document_type='folio' then p_reservation_id
      else (select p.reservation_id from public.payments p where p.id=p_payment_id) end
    for key share;

  -- Lock the request key before the source so concurrent retries cannot bind
  -- one key to two documents. Distinct keys for one source then serialize.
  perform pg_advisory_xact_lock(hashtextextended('financial-document-key:' || p_idempotency_key, 0));
  select * into existing from public.financial_documents d where d.idempotency_key = p_idempotency_key;
  if not found then
    select d.* into existing from public.financial_document_replay_keys k
      join public.financial_documents d on d.id = k.document_id
      where k.idempotency_key = p_idempotency_key;
  end if;
  if existing.id is not null then
    if existing.document_type <> p_document_type
      or (p_document_type = 'receipt' and existing.payment_id is distinct from p_payment_id)
      or (p_document_type = 'folio' and existing.reservation_id is distinct from p_reservation_id) then
      raise exception 'IDEMPOTENCY_CONFLICT';
    end if;
    return jsonb_build_object('documentId', existing.id, 'documentNumber', existing.document_number,
      'documentType', existing.document_type, 'snapshot', existing.snapshot);
  end if;

  if p_document_type = 'receipt' then
    perform pg_advisory_xact_lock(hashtextextended('receipt-document:' || p_payment_id, 0));
    select * into payment from public.payments p where p.id = p_payment_id;
    if not found or payment.status <> 'paid' then raise exception 'PAYMENT_NOT_SETTLED'; end if;
    reservation_id_value := payment.reservation_id;
    -- Same ordering as the customer receipt reader, including historical duplicates.
    select * into existing from public.financial_documents d
      where d.document_type = 'receipt' and d.payment_id = payment.id
      order by d.created_at, d.id limit 1;
  else
    perform pg_advisory_xact_lock(hashtextextended('folio-statement:' || p_reservation_id, 0));
    if not exists (select 1 from public.reservations r where r.id = p_reservation_id) then
      raise exception 'RESERVATION_NOT_FOUND';
    end if;
    reservation_id_value := p_reservation_id;
  end if;

  if existing.id is null then
    document_number_value := (case p_document_type when 'receipt' then 'RCP-' else 'FOL-' end)
      || to_char(clock_timestamp(), 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

    -- Read invoice totals, line items, and frozen policy from one database snapshot.
    select jsonb_build_object(
      'documentType', p_document_type, 'documentNumber', document_number_value,
      'reservationId', r.id, 'confirmationNumber', r.confirmation_number, 'guestName', r.guest_name,
      'roomType', r.room_type, 'checkIn', r.check_in, 'checkOut', r.check_out, 'currency', i.currency,
      'originalFolioAmount', coalesce((i.terminal_settlement->>'originalAmount')::numeric, i.amount),
      'terminalSettlement', i.terminal_settlement, 'folioAmount', i.amount, 'paid', i.paid,
      'balance', i.balance, 'creditBalance', i.credit_balance, 'folioStatus', i.status, 'generatedAt', now(),
      'charges', (select coalesce(jsonb_agg(jsonb_build_object(
        'description', fc.description, 'category', fc.category, 'amount', fc.amount,
        'status', fc.status, 'postedAt', fc.created_at
      ) order by fc.created_at, fc.id), '[]'::jsonb) from public.folio_charges fc where fc.invoice_id = i.id),
      'adjustments', (select coalesce(jsonb_agg(jsonb_build_object(
        'transactionType', fa.transaction_type, 'direction', fa.direction, 'amount', fa.amount,
        'reason', fa.reason, 'createdAt', fa.created_at
      ) order by fa.created_at, fa.id), '[]'::jsonb) from public.financial_adjustments fa where fa.invoice_id = i.id),
      'payments', case when p_document_type = 'receipt' then jsonb_build_array(jsonb_build_object(
        'purpose', payment.purpose, 'method', payment.method, 'reference', payment.reference,
        'amount', payment.amount, 'receivedAt', coalesce(payment.verified_at, payment.created_at)
      )) else (select coalesce(jsonb_agg(jsonb_build_object(
        'purpose', p.purpose, 'method', p.method, 'reference', p.reference, 'amount', p.amount,
        'receivedAt', coalesce(p.verified_at, p.created_at)
      ) order by p.created_at, p.id), '[]'::jsonb) from public.payments p where p.invoice_id = i.id and p.status = 'paid') end
    ),
    case when p_document_type = 'receipt' then payment.amount else i.amount end,
    coalesce((r.operational_policy_snapshot->>'vatRateBp')::integer, policy.vat_rate_bp),
    coalesce((r.operational_policy_snapshot->>'serviceChargeBp')::integer, policy.service_charge_bp),
    case when r.status='checked_out' then r.checked_out_at end,
    case when r.status<>'checked_out' then 'in_stay'
      when i.balance=0 then 'checkout' else 'outstanding' end
    into snapshot_value, gross, vat_bp, service_charge_bp, checkout_at, folio_stage
    from public.reservations r
    join public.invoices i on i.reservation_id = r.id and (p_document_type = 'folio' or i.id = payment.invoice_id)
    left join public.hotel_operational_policies policy on policy.key = 'default'
    where r.id = reservation_id_value;
    if not found then raise exception 'FOLIO_NOT_FOUND'; end if;

    if vat_bp + service_charge_bp > 0 then
      net := round(gross / ((1 + service_charge_bp / 10000.0) * (1 + vat_bp / 10000.0)), 2);
      service_charge := round(net * service_charge_bp / 10000.0, 2);
      vat := gross - net - service_charge;
      snapshot_value := snapshot_value || jsonb_build_object('taxBreakdown', jsonb_build_object(
        'pricingBasis', 'vat_inclusive', 'vatRateBp', vat_bp, 'serviceChargeBp', service_charge_bp,
        'netSubtotal', net, 'serviceCharge', service_charge, 'vatAmount', vat, 'grossTotal', gross));
    end if;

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
    end if;
  end if;

  if existing.id is not null then
    insert into public.financial_document_replay_keys(idempotency_key, document_id)
      values (p_idempotency_key, existing.id);
    return jsonb_build_object('documentId', existing.id, 'documentNumber', existing.document_number,
      'documentType', existing.document_type, 'snapshot', existing.snapshot, 'deduplicated', true);
  end if;

  insert into public.financial_documents(document_number, document_type, reservation_id, payment_id, snapshot, generated_by, idempotency_key, created_at)
    values (document_number_value, p_document_type, reservation_id_value, payment.id, snapshot_value, p_staff_user_id, p_idempotency_key,
      case when p_document_type='folio' then clock_timestamp() else now() end)
    returning id into document_id_value;
  insert into public.audit_logs(user_id, action, entity_type, entity_id, after_data)
    values (p_staff_user_id, 'generate_financial_document', 'financial_document', document_id_value::text,
      jsonb_build_object('documentNumber', document_number_value, 'documentType', p_document_type, 'reservationId', reservation_id_value));
  return jsonb_build_object('documentId', document_id_value, 'documentNumber', document_number_value,
    'documentType', p_document_type, 'snapshot', snapshot_value);
end $function$;

CREATE OR REPLACE FUNCTION public.hotel_issue_settled_checkout_folio(p_reservation_id text, p_staff_user_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  departure_at timestamptz;
  document_number text;
begin
  if not exists(select 1 from hotel_automation_settings
    where key='default' and automatic_checkout_folio_enabled) then return null; end if;
  if not exists(select 1 from user_accounts where id=p_staff_user_id and active
    and account_status='active' and not coalesce(recovery_required,false)
    and role = 'front_desk') then return null; end if;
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
$function$;


-- ---------------------------------------------------------------------------
-- Cash drawer: Front Desk operates; Manager/Owner close abandoned drawers and reconcile
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.accounting_open_cash_shift(p_staff_user_id uuid, p_location text, p_opening_amount numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text;v_id uuid;begin
 select role into actor from user_accounts where id=p_staff_user_id and active;if actor is null or actor<>'front_desk'then raise exception'CASH_SHIFT_FORBIDDEN';end if;
 if p_opening_amount is null or p_opening_amount<0 then raise exception'INVALID_OPENING_AMOUNT';end if;
 perform pg_advisory_xact_lock(hashtextextended('cash_shift_open',0));
 if exists(select 1 from cash_shifts where status='open')then raise exception'CASH_SHIFT_ALREADY_OPEN';end if;
 insert into cash_shifts(staff_user_id,location,opening_amount)values(p_staff_user_id,coalesce(nullif(trim(p_location),''),'Front Desk'),round(p_opening_amount,2))returning id into v_id;
 insert into audit_logs(user_id,action,entity_type,entity_id,after_data)values(p_staff_user_id,'open_cash_shift','cash_shift',v_id::text,jsonb_build_object('openingAmount',round(p_opening_amount,2),'location',coalesce(nullif(trim(p_location),''),'Front Desk')));
 return jsonb_build_object('shiftId',v_id,'status','open','openingAmount',round(p_opening_amount,2));end$function$;

CREATE OR REPLACE FUNCTION public.cash_count_context(p_shift_id uuid, p_staff_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text; s cash_shifts%rowtype; d cash_count_drafts%rowtype; basis text; expected numeric;
begin
 select role into actor from user_accounts where id=p_staff_user_id and active;
 if actor is null or actor not in('front_desk','manager','owner') then raise exception 'CASH_SHIFT_FORBIDDEN'; end if;
 -- A designated Manager or the Owner may count and close a drawer someone else opened.
 if actor<>'front_desk' then actor:=hotel_financial_actor(p_staff_user_id,'CASH_SHIFT_FORBIDDEN'); end if;
 perform pg_advisory_xact_lock(hashtextextended('cash_shift_open',0));
 select * into s from cash_shifts where id=p_shift_id;
 if not found then raise exception 'CASH_SHIFT_NOT_FOUND'; end if;
 if actor='front_desk' and s.staff_user_id<>p_staff_user_id then raise exception 'CASH_SHIFT_FORBIDDEN'; end if;
 basis:=cash_shift_count_basis(s.id);
 select * into d from cash_count_drafts where cash_shift_id=s.id and actor_id=p_staff_user_id and actor_role=actor;
 if s.status='open' then
  select s.opening_amount+coalesce(sum(case when purpose='refund' then -amount else amount end),0) into expected
   from payments where cash_shift_id=s.id and status='paid';
 else expected:=s.expected_cash; end if;
 return jsonb_build_object('status',s.status,'basis',basis,'expectedCash',expected,'draft',case when d.cash_shift_id is null then null else
  jsonb_build_object('actualCash',d.actual_cash,'notes',d.notes,'basis',d.basis,'version',d.version,'closeKey',d.close_key,
   'updatedAt',d.updated_at,'invalidatedAt',d.invalidated_at,'stale',d.basis is distinct from basis) end);
end$function$;

CREATE OR REPLACE FUNCTION public.save_cash_count_draft(p_shift_id uuid, p_staff_user_id uuid, p_actual_cash numeric, p_notes text, p_basis text, p_version integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text; s cash_shifts%rowtype; d cash_count_drafts%rowtype;
begin
 select role into actor from user_accounts where id=p_staff_user_id and active;
 if actor is null or actor not in('front_desk','manager','owner') then raise exception 'CASH_SHIFT_FORBIDDEN'; end if;
 -- A designated Manager or the Owner may count and close a drawer someone else opened.
 if actor<>'front_desk' then actor:=hotel_financial_actor(p_staff_user_id,'CASH_SHIFT_FORBIDDEN'); end if;
 perform pg_advisory_xact_lock(hashtextextended('cash_shift_open',0));
 select * into s from cash_shifts where id=p_shift_id for update;
 if not found then raise exception 'CASH_SHIFT_NOT_FOUND'; end if;
 if actor='front_desk' and s.staff_user_id<>p_staff_user_id then raise exception 'CASH_SHIFT_FORBIDDEN'; end if;
 if s.status<>'open' then raise exception 'CASH_SHIFT_NOT_OPEN'; end if;
 if p_actual_cash is null or p_actual_cash<0 or p_actual_cash>10000000 or p_actual_cash='NaN'::numeric
  or length(coalesce(p_notes,''))>400 or p_version is null or p_version<0 then raise exception 'INVALID_COUNTED_CASH'; end if;
 if p_basis is distinct from cash_shift_count_basis(s.id) then raise exception 'CASH_ACTIVITY_CHANGED'; end if;
 select * into d from cash_count_drafts where cash_shift_id=s.id and actor_id=p_staff_user_id and actor_role=actor for update;
 if coalesce(d.version,0)<>p_version then raise exception 'DRAFT_VERSION_CONFLICT'; end if;
 insert into cash_count_drafts(cash_shift_id,actor_id,actor_role,actual_cash,notes,basis,version)
 values(s.id,p_staff_user_id,actor,round(p_actual_cash,2),coalesce(p_notes,''),p_basis,1)
 on conflict(cash_shift_id,actor_id,actor_role) do update set actual_cash=excluded.actual_cash,notes=excluded.notes,basis=excluded.basis,
  version=cash_count_drafts.version+1,close_key=gen_random_uuid(),updated_at=now(),invalidated_at=null;
 insert into audit_logs(user_id,action,entity_type,entity_id,after_data) values(p_staff_user_id,'save_cash_count_draft','cash_shift',s.id::text,jsonb_build_object('draftOnly',true));
 return cash_count_context(s.id,p_staff_user_id)->'draft';
end$function$;

CREATE OR REPLACE FUNCTION public.close_cash_count_draft(p_shift_id uuid, p_staff_user_id uuid, p_version integer, p_idempotency_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text; s cash_shifts%rowtype; d cash_count_drafts%rowtype; result jsonb;
begin
 perform hotel_lock_operating_day();
 select role into actor from user_accounts where id=p_staff_user_id and active;
 if actor is null or actor not in('front_desk','manager','owner') then raise exception 'CASH_SHIFT_FORBIDDEN'; end if;
 -- A designated Manager or the Owner may count and close a drawer someone else opened.
 if actor<>'front_desk' then actor:=hotel_financial_actor(p_staff_user_id,'CASH_SHIFT_FORBIDDEN'); end if;
 perform pg_advisory_xact_lock(hashtextextended('cash_shift_open',0));
 select * into s from cash_shifts where id=p_shift_id for update;
 if not found then raise exception 'CASH_SHIFT_NOT_FOUND'; end if;
 if actor='front_desk' and s.staff_user_id<>p_staff_user_id then raise exception 'CASH_SHIFT_FORBIDDEN'; end if;
 select * into d from cash_count_drafts where cash_shift_id=s.id and actor_id=p_staff_user_id and actor_role=actor for update;
 if d.cash_shift_id is null or d.version is distinct from p_version or d.close_key is distinct from p_idempotency_key then raise exception 'DRAFT_VERSION_CONFLICT'; end if;
 if s.status='open' and d.basis is distinct from cash_shift_count_basis(s.id) then raise exception 'CASH_ACTIVITY_CHANGED'; end if;
 result:=accounting_close_cash_shift(s.id,d.actual_cash,d.notes,p_idempotency_key,p_staff_user_id);
 update cash_count_drafts set invalidated_at=coalesce(invalidated_at,now()) where cash_shift_id=s.id;
 return result-'cashCollected'-'cashPaidOut';
end$function$;

CREATE OR REPLACE FUNCTION public.accounting_close_cash_shift(p_shift_id uuid, p_actual_cash numeric, p_notes text, p_idempotency_key uuid, p_staff_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text;s cash_shifts%rowtype;existing cash_shifts%rowtype;v_in numeric;v_out numeric;v_expected numeric;v_variance numeric;begin
 select role into actor from user_accounts where id=p_staff_user_id and active;if actor is null or actor not in('front_desk','manager','owner')then raise exception'CASH_SHIFT_FORBIDDEN';end if;
 if actor<>'front_desk' then actor:=hotel_financial_actor(p_staff_user_id,'CASH_SHIFT_FORBIDDEN'); end if;
 perform pg_advisory_xact_lock(hashtextextended('cash_shift_open',0));
 select * into existing from cash_shifts where close_idempotency_key=p_idempotency_key;
 if found then if existing.id<>p_shift_id or existing.actual_cash<>round(p_actual_cash,2) or (existing.staff_user_id<>p_staff_user_id and actor='front_desk') then raise exception 'IDEMPOTENCY_CONFLICT'; end if; return jsonb_build_object('shiftId',existing.id,'status',existing.status,'expectedCash',existing.expected_cash,'actualCash',existing.actual_cash,'variance',existing.variance);end if;
 if p_actual_cash is null or p_actual_cash<0 or p_idempotency_key is null then raise exception'INVALID_COUNTED_CASH';end if;
 select * into s from cash_shifts where id=p_shift_id for update;if not found then raise exception'CASH_SHIFT_NOT_FOUND';end if;
 if s.status<>'open'then raise exception'CASH_SHIFT_NOT_OPEN';end if;
 if s.staff_user_id<>p_staff_user_id and actor='front_desk'then raise exception'CASH_SHIFT_FORBIDDEN';end if;
 select coalesce(sum(amount),0)into v_in from payments where cash_shift_id=s.id and status='paid'and purpose<>'refund';
 select coalesce(sum(amount),0)into v_out from payments where cash_shift_id=s.id and status='paid'and purpose='refund';
 v_expected:=round(s.opening_amount+v_in-v_out,2);v_variance:=round(round(p_actual_cash,2)-v_expected,2);
 update cash_shifts set status='closed',closed_at=now(),expected_cash=v_expected,actual_cash=round(p_actual_cash,2),variance=v_variance,close_notes=nullif(trim(p_notes),''),close_idempotency_key=p_idempotency_key where id=s.id;
 insert into audit_logs(user_id,action,entity_type,entity_id,after_data)values(p_staff_user_id,'close_cash_shift','cash_shift',s.id::text,jsonb_build_object('expectedCash',v_expected,'actualCash',round(p_actual_cash,2),'variance',v_variance,'cashCollected',v_in,'cashPaidOut',v_out));
 return jsonb_build_object('shiftId',s.id,'status','closed','expectedCash',v_expected,'actualCash',round(p_actual_cash,2),'variance',v_variance,'cashCollected',v_in,'cashPaidOut',v_out);end$function$;

CREATE OR REPLACE FUNCTION public.accounting_reconcile_cash_shift(p_shift_id uuid, p_staff_user_id uuid, p_notes text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text;s cash_shifts%rowtype;begin
 actor:=hotel_financial_actor(p_staff_user_id,'RECONCILIATION_FORBIDDEN');
 select * into s from cash_shifts where id=p_shift_id for update;if not found then raise exception'CASH_SHIFT_NOT_FOUND';end if;
 if s.status='reconciled'then return jsonb_build_object('shiftId',s.id,'status',s.status,'variance',s.variance);end if;
 if s.status<>'closed'then raise exception'CASH_SHIFT_NOT_CLOSED';end if;
 if coalesce(s.variance,0)<>0 and nullif(trim(p_notes),'')is null then raise exception'VARIANCE_EXPLANATION_REQUIRED';end if;
 update cash_shifts set status='reconciled',reconciled_by=p_staff_user_id,reconciled_at=now(),reconciliation_notes=nullif(trim(p_notes),'')where id=s.id;
 insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)values(p_staff_user_id,'reconcile_cash_shift','cash_shift',s.id::text,jsonb_build_object('status',s.status,'variance',s.variance),jsonb_build_object('status','reconciled','variance',s.variance,'notes',nullif(trim(p_notes),'')));
 return jsonb_build_object('shiftId',s.id,'status','reconciled','variance',s.variance);end$function$;

CREATE OR REPLACE FUNCTION public.review_cash_exception(p_actor uuid, p_payment uuid, p_note text, p_version integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare prior cash_exception_reviews%rowtype;
begin
 perform hotel_financial_actor(p_actor,'RECONCILIATION_FORBIDDEN');
 if length(trim(coalesce(p_note,''))) not between 3 and 1000 then raise exception 'REASON_REQUIRED'; end if;
 perform 1 from payments where id=p_payment and method='cash' and status='paid' and cash_shift_id is null for update;
 if not found then raise exception 'CASH_EXCEPTION_NOT_FOUND'; end if;
 select * into prior from cash_exception_reviews where payment_id=p_payment;
 if coalesce(prior.version,0)<>p_version then raise exception 'CASH_EXCEPTION_STALE'; end if;
 insert into cash_exception_reviews(payment_id,note,reviewed_by) values(p_payment,trim(p_note),p_actor)
 on conflict(payment_id) do update set note=excluded.note,reviewed_by=excluded.reviewed_by,reviewed_at=now(),version=cash_exception_reviews.version+1;
 insert into audit_logs(user_id,action,entity_type,entity_id,after_data) values(p_actor,'cash_exception_reviewed','payment',p_payment::text,jsonb_build_object('note',trim(p_note),'version',coalesce(prior.version,0)+1));
end$function$;


-- ---------------------------------------------------------------------------
-- Operating day and night audit
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.hotel_can_manage_operating_day(p_actor uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from user_accounts u cross join hotel_operational_policies p
    where p.key='default' and u.id=p_actor and u.active and u.account_status='active'
      and not coalesce(u.recovery_required,false)
      and (u.role='owner'
        or (u.role='manager' and u.id in (p.day_close_primary_id,p.day_close_backup_id)))
  );
$function$;

CREATE OR REPLACE FUNCTION public.hotel_night_audit_preview(p_actor uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text;p hotel_operational_policies%rowtype;metrics jsonb;blockers jsonb:='[]';warnings jsonb:='[]';item record;folio_review jsonb;begin
 actor:=hotel_actor(p_actor,array['front_desk','manager','owner']);select * into p from hotel_operational_policies where key='default';
 if p.operating_date is null then return jsonb_build_object('active',false,'canManage',hotel_can_manage_operating_day(p_actor),'calendarDate',hotel_today(),'blockers',jsonb_build_array(jsonb_build_object('code','OPERATING_DAY_NOT_ACTIVE')),'warnings','[]'::jsonb);end if;
 for item in select id,status,check_in,check_out from reservations where
  (status in('pending','confirmed') and check_in<=p.operating_date and (status<>'pending' or lower(coalesce(source,''))<>'website' or payment_due_at is null or payment_due_at>now())) or
  (status='checked_in' and check_out<=p.operating_date)
 loop blockers:=blockers||jsonb_build_array(jsonb_build_object('code',case when item.status='checked_in' then 'UNRESOLVED_DEPARTURE' else 'UNRESOLVED_ARRIVAL' end,'reservationId',item.id));end loop;
 -- Only drawers that belong to the day being closed; a drawer opened on a
 -- later hotel-local date carries into the next business day.
 if exists(select 1 from cash_shifts where status='open' and (opened_at at time zone p.hotel_timezone)::date<=p.operating_date) then blockers:=blockers||jsonb_build_array(jsonb_build_object('code','OPEN_CASH_SHIFT'));end if;
 if exists(select 1 from cash_shifts where status='closed' and reconciled_at is null) then warnings:=warnings||jsonb_build_array(jsonb_build_object('code','UNRECONCILED_CASH_SHIFT'));end if;
 metrics:=hotel_daily_metrics(p.operating_date);
 if p.operating_date>=hotel_today() then blockers:=blockers||jsonb_build_array(jsonb_build_object('code','CALENDAR_DAY_STILL_OPEN'));end if;
 if (now() at time zone p.hotel_timezone)<(p.operating_date+coalesce(p.no_show_cutoff_time,'23:59'::time)) then blockers:=blockers||jsonb_build_array(jsonb_build_object('code','CLOSE_CUTOFF_NOT_REACHED'));end if;
 if jsonb_array_length(metrics->'unreconciledInvoices')>0 then blockers:=blockers||jsonb_build_array(jsonb_build_object('code','LEDGER_RECONCILIATION_REQUIRED'));end if;
 if jsonb_array_length(metrics->'missingRates')>0 then blockers:=blockers||jsonb_build_array(jsonb_build_object('code','FROZEN_RATES_REQUIRED'));end if;
 folio_review:=hotel_folio_total_review(p.operating_date);
 if jsonb_array_length(folio_review)>0 then warnings:=warnings||jsonb_build_array(jsonb_build_object('code','FOLIO_TOTAL_REVIEW','invoiceIds',folio_review));end if;
 if exists(select 1 from housekeeping_tasks where inspection_status='pending') then warnings:=warnings||jsonb_build_array(jsonb_build_object('code','PENDING_INSPECTIONS'));end if;
 if exists(select 1 from hotel_handovers where not archived and status<>'resolved') then warnings:=warnings||jsonb_build_array(jsonb_build_object('code','OPEN_HANDOVER_WORK'));end if;
 return jsonb_build_object('active',true,'canManage',hotel_can_manage_operating_day(p_actor),'businessDate',p.operating_date,'calendarDate',hotel_today(),'timezone',p.hotel_timezone,'version',p.operating_version,'assessedAt',clock_timestamp(),
 'blockers',blockers,'warnings',warnings,'metrics',case when actor in('manager','owner') then metrics else null end,
 'recentCloses',case when actor in('manager','owner') then coalesce((select jsonb_agg(to_jsonb(c)) from (select * from hotel_night_audits order by business_date desc limit 30)c),'[]'::jsonb) else '[]'::jsonb end);
end$function$;

CREATE OR REPLACE FUNCTION public.hotel_operating_day(p_actor uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p hotel_operational_policies%rowtype;begin
 perform hotel_actor(p_actor,array['front_desk','manager','owner','housekeeping','maintenance']);
 select * into p from hotel_operational_policies where key='default';
 return jsonb_build_object('active',p.operating_date is not null,'businessDate',p.operating_date,'calendarDate',hotel_today(),
 'timezone',p.hotel_timezone,'version',p.operating_version,'activatedAt',p.operating_activated_at,'lagging',p.operating_date<hotel_today());
end$function$;


-- ---------------------------------------------------------------------------
-- Owner-only finance: fees, gateway exceptions, period reconciliation, refunds, deposit proofs
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.hotel_fee_save(p_code text, p_name text, p_amount numeric, p_active boolean, p_version integer, p_actor uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare fee hotel_fee_catalog%rowtype;begin
 perform hotel_actor(p_actor,array['owner']);perform pg_advisory_xact_lock(hashtextextended(p_code,2));
 select * into fee from hotel_fee_catalog where code=p_code for update;
 if coalesce(fee.version,0)<>p_version then raise exception 'STALE_FEE';end if;
 if p_amount is null or p_amount<=0 or p_amount>10000000 then raise exception 'INVALID_FEE';end if;
 insert into hotel_fee_catalog(code,name,unit_amount,active,updated_by) values(p_code,trim(p_name),round(p_amount,2),p_active,p_actor)
 on conflict(code) do update set name=excluded.name,unit_amount=excluded.unit_amount,active=excluded.active,version=hotel_fee_catalog.version+1,updated_by=p_actor,updated_at=now() returning * into fee;
 insert into audit_logs(user_id,action,entity_type,entity_id,after_data) values(p_actor,'fee_catalog_save','hotel_fee',p_code,to_jsonb(fee));return to_jsonb(fee);
end$function$;

CREATE OR REPLACE FUNCTION public.resolve_xendit_payment_review(p_payment uuid, p_actor uuid, p_evidence text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare review xendit_payment_reviews%rowtype;
begin
  if not exists(select 1 from user_accounts where id=p_actor and active and not recovery_required and role='owner') then
    raise exception 'ACCOUNTING_AUTHORITY_REQUIRED';
  end if;
  if p_evidence is null or length(trim(p_evidence)) not between 8 and 500 then raise exception 'REVIEW_EVIDENCE_REQUIRED'; end if;
  select * into review from xendit_payment_reviews where payment_id=p_payment for update;
  if not found or review.state<>'open' then raise exception 'PAYMENT_REVIEW_NOT_OPEN'; end if;
  update xendit_payment_reviews set state='resolved',resolution=trim(p_evidence),resolved_at=now(),reviewed_by=p_actor
    where payment_id=p_payment;
  insert into audit_logs(user_id,action,entity_type,entity_id,after_data)
    values(p_actor,'resolve_xendit_payment_review','payment',p_payment::text,jsonb_build_object('reason',review.reason,'evidence',trim(p_evidence)));
end $function$;

CREATE OR REPLACE FUNCTION public.accounting_reconcile_payments(p_period_start date, p_period_end date, p_method text, p_settled_amount numeric, p_notes text, p_idempotency_key uuid, p_staff_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text;existing payment_reconciliations%rowtype;v_in numeric;v_out numeric;v_expected numeric;v_variance numeric;v_status text;v_id uuid;v_method text;begin
 select role into actor from user_accounts where id=p_staff_user_id and active;if actor is null or actor<>'owner'then raise exception'RECONCILIATION_FORBIDDEN';end if;
 select * into existing from payment_reconciliations where idempotency_key=p_idempotency_key;
 if found then return jsonb_build_object('reconciliationId',existing.id,'expectedAmount',existing.expected_amount,'settledAmount',existing.settled_amount,'variance',existing.variance,'status',existing.status);end if;
 v_method:=lower(nullif(trim(p_method),''));if v_method is null then raise exception'PAYMENT_METHOD_REQUIRED';end if;
 if p_period_start is null or p_period_end is null or p_period_end<p_period_start then raise exception'INVALID_RECONCILIATION_PERIOD';end if;
 if p_settled_amount is null or p_settled_amount<0 then raise exception'INVALID_SETTLED_AMOUNT';end if;
 select coalesce(sum(amount),0)into v_in from payments where lower(method)=v_method and status='paid'and purpose<>'refund'and coalesce(verified_at,created_at)::date between p_period_start and p_period_end;
 select coalesce(sum(amount),0)into v_out from payments where lower(method)=v_method and status='paid'and purpose='refund'and coalesce(verified_at,created_at)::date between p_period_start and p_period_end;
 v_expected:=round(v_in-v_out,2);v_variance:=round(round(p_settled_amount,2)-v_expected,2);v_status:=case when v_variance=0 then'balanced'else'variance'end;
 if v_status='variance'and nullif(trim(p_notes),'')is null then raise exception'VARIANCE_EXPLANATION_REQUIRED';end if;
 insert into payment_reconciliations(period_start,period_end,payment_method,expected_amount,settled_amount,variance,status,notes,reconciled_by,idempotency_key)
 values(p_period_start,p_period_end,v_method,v_expected,round(p_settled_amount,2),v_variance,v_status,nullif(trim(p_notes),''),p_staff_user_id,p_idempotency_key)returning id into v_id;
 insert into audit_logs(user_id,action,entity_type,entity_id,after_data)values(p_staff_user_id,'reconcile_payments','payment_reconciliation',v_id::text,jsonb_build_object('periodStart',p_period_start,'periodEnd',p_period_end,'method',v_method,'expectedAmount',v_expected,'settledAmount',round(p_settled_amount,2),'variance',v_variance,'status',v_status));
 return jsonb_build_object('reconciliationId',v_id,'expectedAmount',v_expected,'settledAmount',round(p_settled_amount,2),'variance',v_variance,'status',v_status);end$function$;

CREATE OR REPLACE FUNCTION public.process_refund(p_refund_id uuid, p_staff_user_id uuid, p_reference text, p_payout_method text, p_cash_shift_id uuid)
 RETURNS TABLE(refund_status text, refund_amount numeric, net_paid numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  actor text;
  rr refund_requests%rowtype;
  i invoices%rowtype;
  r reservations%rowtype;
  saved_payment payments%rowtype;
  cash_payout boolean := coalesce(p_payout_method='cash',false);
  v_gross numeric;
  v_refunded numeric;
  v_net numeric;
begin
  perform hotel_lock_operating_day();
  select role into actor from user_accounts where id=p_staff_user_id and active;
  if actor is null or actor <> 'owner' then
    raise exception 'REFUND_PROCESSING_FORBIDDEN';
  end if;
  if (p_payout_method is not null and p_payout_method not in ('cash','noncash'))
     or (not cash_payout and p_cash_shift_id is not null) then
    raise exception 'INVALID_REFUND_PAYOUT';
  end if;
  if cash_payout then
    if p_cash_shift_id is null then raise exception 'REFUND_DRAWER_REQUIRED'; end if;
    -- Same lock order as cash collection: operating day, shared drawer, then folio.
    perform pg_advisory_xact_lock(hashtextextended('cash_shift_open',0));
  end if;

  select * into rr from refund_requests where id=p_refund_id;
  perform 1 from reservations where id=rr.reservation_id for update;
  perform 1 from invoices where id=rr.invoice_id for update;
  select * into rr from refund_requests where id=p_refund_id for update;
  if not found then raise exception 'REFUND_NOT_FOUND'; end if;
  select * into i from invoices where id=rr.invoice_id;
  select * into r from reservations where id=rr.reservation_id;
  select coalesce(sum(amount),0) into v_gross from payments where invoice_id=i.id and status='paid' and purpose<>'refund';
  select coalesce(sum(amount),0) into v_refunded from payments where invoice_id=i.id and status='paid' and purpose='refund';
  select * into saved_payment from payments where idempotency_key=rr.id;

  if saved_payment.id is not null and (saved_payment.invoice_id is distinct from i.id
     or saved_payment.purpose is distinct from 'refund' or saved_payment.status is distinct from 'paid') then
    raise exception 'REFUND_PAYOUT_CONFLICT';
  end if;
  if (saved_payment.id is not null or rr.status='processed') and p_payout_method is not null and
     (saved_payment.reference is distinct from trim(p_reference)
      or saved_payment.cash_shift_id is distinct from p_cash_shift_id) then
    raise exception 'REFUND_PAYOUT_CONFLICT';
  end if;
  if rr.status='processed' then
    return query select rr.status,rr.eligible_amount,greatest(round(v_gross-v_refunded,2),0);
    return;
  end if;
  if rr.status not in ('pending','failed') or rr.eligible_amount<=0 then raise exception 'REFUND_NOT_PENDING'; end if;
  if nullif(trim(p_reference),'') is null then raise exception 'REFUND_REFERENCE_REQUIRED'; end if;
  if cash_payout then
    perform 1 from cash_shifts where id=p_cash_shift_id and status='open' for update;
    if not found then raise exception 'REFUND_DRAWER_CHANGED'; end if;
  end if;

  if i.terminal_settlement is not null then
    if rr.eligible_amount>i.credit_balance and rr.exception_approval_id is not null then
      perform 1 from manager_approval_requests
      where id=rr.exception_approval_id and status='approved' and execution_status='awaiting_execution'
        and reservation_id=r.id and request_type='refund_exception'
        and round((requested_action->>'amount')::numeric,2)=rr.eligible_amount;
      if not found then raise exception 'REFUND_EXCEPTION_NOT_APPROVED'; end if;
      -- The approved fee waiver increases the folio credit before the payout.
      declare c folio_charges%rowtype; waiver numeric; reversed numeric;
      begin
        select * into c from folio_charges where id=(i.terminal_settlement->>'chargeId')::uuid for update;
        select coalesce(sum(amount),0) into reversed from financial_adjustments
        where source_charge_id=c.id and transaction_type='reversal';
        waiver:=round(rr.eligible_amount-i.credit_balance,2);
        if c.id is null or waiver>c.amount-reversed then raise exception 'REFUND_EXCEEDS_FOLIO_CREDIT'; end if;
        insert into financial_adjustments(invoice_id,reservation_id,transaction_type,direction,amount,reason,source_charge_id,created_by,idempotency_key,manager_approval_id)
        values(i.id,r.id,'reversal','credit',waiver,'Manager-approved policy fee waiver: '||rr.reason,c.id,p_staff_user_id,rr.id,rr.exception_approval_id);
        update folio_charges set status=case when reversed+waiver=c.amount then 'reversed' else 'partially_reversed' end where id=c.id;
        update invoices set amount=amount-waiver where id=i.id;
      end;
      select * into i from sync_invoice_financials(i.id);
    end if;
    if rr.eligible_amount>i.credit_balance then raise exception 'REFUND_EXCEEDS_FOLIO_CREDIT'; end if;
  end if;
  if round(v_refunded+rr.eligible_amount,2)>round(v_gross,2) then raise exception 'REFUND_EXCEEDS_RECEIVED'; end if;

  if saved_payment.id is null then
    insert into payments(invoice_id,reservation_id,amount,currency,method,reference,purpose,status,idempotency_key,received_by,verified_at,cash_shift_id)
    values(i.id,r.id,rr.eligible_amount,'PHP','manual_refund',trim(p_reference),'refund','paid',rr.id,p_staff_user_id,now(),p_cash_shift_id);
  end if;
  insert into refund_attempts(refund_request_id,status,reference,attempted_by)
  values(rr.id,'processed',trim(p_reference),p_staff_user_id);
  update refund_requests set status='processed',processed_by=p_staff_user_id,processed_at=now(),reference=trim(p_reference) where id=rr.id;
  select coalesce(sum(amount),0) into v_refunded from payments where invoice_id=i.id and status='paid' and purpose='refund';
  v_net:=greatest(round(v_gross-v_refunded,2),0);
  if i.terminal_settlement is not null then
    perform sync_invoice_financials(i.id);
    update invoices set status=case when credit_balance>0 then 'refund_pending' when amount=0 then 'refunded' else 'partial_refund' end where id=i.id;
  else
    update invoices set paid=v_net,balance=0,credit_balance=0,status=case when v_net=0 then 'refunded' else 'partial_refund' end where id=i.id;
  end if;
  update reservations set payment_status=case when v_net=0 then 'refunded' else 'partial_refund' end where id=r.id;
  insert into audit_logs(user_id,action,entity_type,entity_id,after_data)
  values(p_staff_user_id,'process_refund','refund_request',rr.id::text,
    jsonb_build_object('reservationId',r.id,'amount',rr.eligible_amount,'reference',trim(p_reference),
      'payoutMethod',coalesce(p_payout_method,'noncash'),'cashShiftId',p_cash_shift_id));
  return query select 'processed'::text,rr.eligible_amount,v_net;
end;
$function$;

CREATE OR REPLACE FUNCTION public.process_refund_with_payout(p_refund_id uuid, p_staff_user_id uuid, p_reference text, p_method text, p_cash_shift_id uuid)
 RETURNS TABLE(refund_status text, refund_amount numeric, net_paid numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text; rr refund_requests%rowtype; i invoices%rowtype; r reservations%rowtype;
 existing payments%rowtype; v_gross numeric; v_refunded numeric; v_net numeric;
begin
 perform hotel_lock_operating_day();
 select role into actor from user_accounts where id=p_staff_user_id and active;
 if actor is distinct from 'owner' then raise exception 'REFUND_PROCESSING_FORBIDDEN'; end if;
 if p_method is null or p_method not in('cash','bank_transfer','gcash','card')
  or (p_method='cash')<>(p_cash_shift_id is not null) then raise exception 'REFUND_PAYOUT_INVALID'; end if;
 if length(trim(coalesce(p_reference,''))) not between 2 and 120 then raise exception 'REFUND_REFERENCE_REQUIRED'; end if;
 -- ponytail: property-wide drawer lock matches existing collection/close; split
 -- by cash point only if multiple simultaneously open drawers are introduced.
 if p_method='cash' then perform pg_advisory_xact_lock(hashtextextended('cash_shift_open',0)); end if;
 select * into rr from refund_requests where id=p_refund_id;
 if not found then raise exception 'REFUND_NOT_FOUND'; end if;
 select * into r from reservations where id=rr.reservation_id for update;
 select * into i from invoices where id=rr.invoice_id for update;
 select * into rr from refund_requests where id=p_refund_id for update;
 select * into existing from payments where idempotency_key=rr.id;
 select coalesce(sum(amount),0) into v_gross from payments where invoice_id=i.id and status='paid' and purpose<>'refund';
 select coalesce(sum(amount),0) into v_refunded from payments where invoice_id=i.id and status='paid' and purpose='refund';
 if rr.status='processed' then
  if existing.id is null or existing.method<>p_method or existing.cash_shift_id is distinct from p_cash_shift_id
   or existing.reference<>trim(p_reference) then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
  return query select rr.status,rr.eligible_amount,greatest(round(v_gross-v_refunded,2),0); return;
 end if;
 if rr.status not in('pending','failed') or rr.eligible_amount<=0 then raise exception 'REFUND_NOT_PENDING'; end if;
 if existing.id is not null then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
 if p_method='cash' then
  perform 1 from cash_shifts where id=p_cash_shift_id and status='open' for update;
  if not found then raise exception 'CASH_SHIFT_REQUIRED'; end if;
  if rr.eligible_amount > (select opening_amount from cash_shifts where id=p_cash_shift_id)
    + (select coalesce(sum(case when purpose='refund' then -amount else amount end),0)
       from payments where cash_shift_id=p_cash_shift_id and status='paid') then
   raise exception 'INSUFFICIENT_DRAWER_CASH';
  end if;
 end if;
 -- Preserve the cancellation settlement's approved fee-waiver execution.
 if i.terminal_settlement is not null then
  if rr.eligible_amount>i.credit_balance and rr.exception_approval_id is not null then
   perform 1 from manager_approval_requests where id=rr.exception_approval_id and status='approved'
    and execution_status='awaiting_execution' and reservation_id=r.id and request_type='refund_exception'
    and round((requested_action->>'amount')::numeric,2)=rr.eligible_amount;
   if not found then raise exception 'REFUND_EXCEPTION_NOT_APPROVED'; end if;
   declare c folio_charges%rowtype; waiver numeric; reversed numeric; begin
    select * into c from folio_charges where id=(i.terminal_settlement->>'chargeId')::uuid for update;
    select coalesce(sum(amount),0) into reversed from financial_adjustments where source_charge_id=c.id and transaction_type='reversal';
    waiver:=round(rr.eligible_amount-i.credit_balance,2);
    if c.id is null or waiver>c.amount-reversed then raise exception 'REFUND_EXCEEDS_FOLIO_CREDIT'; end if;
    insert into financial_adjustments(invoice_id,reservation_id,transaction_type,direction,amount,reason,source_charge_id,created_by,idempotency_key,manager_approval_id)
    values(i.id,r.id,'reversal','credit',waiver,'Manager-approved policy fee waiver: '||rr.reason,c.id,p_staff_user_id,rr.id,rr.exception_approval_id);
    update folio_charges set status=case when reversed+waiver=c.amount then 'reversed' else 'partially_reversed' end where id=c.id;
    update invoices set amount=amount-waiver where id=i.id;
   end;
   select * into i from sync_invoice_financials(i.id);
  end if;
  if rr.eligible_amount>i.credit_balance then raise exception 'REFUND_EXCEEDS_FOLIO_CREDIT'; end if;
 end if;
 if round(v_refunded+rr.eligible_amount,2)>round(v_gross,2) then raise exception 'REFUND_EXCEEDS_RECEIVED'; end if;
 insert into payments(invoice_id,reservation_id,amount,currency,method,reference,purpose,status,idempotency_key,received_by,verified_at,cash_shift_id)
 values(i.id,r.id,rr.eligible_amount,'PHP',p_method,trim(p_reference),'refund','paid',rr.id,p_staff_user_id,now(),p_cash_shift_id);
 insert into refund_attempts(refund_request_id,status,reference,attempted_by) values(rr.id,'processed',trim(p_reference),p_staff_user_id);
 update refund_requests set status='processed',processed_by=p_staff_user_id,processed_at=now(),reference=trim(p_reference) where id=rr.id;
 v_net:=greatest(round(v_gross-v_refunded-rr.eligible_amount,2),0);
 if i.terminal_settlement is not null then
  perform sync_invoice_financials(i.id);
  update invoices set status=case when credit_balance>0 then 'refund_pending' when amount=0 then 'refunded' else 'partial_refund' end where id=i.id;
 else
  update invoices set paid=v_net,balance=0,credit_balance=0,status=case when v_net=0 then 'refunded' else 'partial_refund' end where id=i.id;
 end if;
 update reservations set payment_status=case when v_net=0 then 'refunded' else 'partial_refund' end where id=r.id;
 insert into audit_logs(user_id,action,entity_type,entity_id,after_data) values(p_staff_user_id,'process_refund','refund_request',rr.id::text,
  jsonb_build_object('reservationId',r.id,'amount',rr.eligible_amount,'reference',trim(p_reference),'method',p_method,'cashShiftId',p_cash_shift_id));
 return query select 'processed'::text,rr.eligible_amount,v_net;
end$function$;

CREATE OR REPLACE FUNCTION public.accounting_fail_refund(p_refund_id uuid, p_staff_user_id uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text;rr refund_requests%rowtype;v_attempts integer;begin
 perform public.hotel_lock_operating_day();
 select role into actor from user_accounts where id=p_staff_user_id and active;if actor is null or actor<>'owner'then raise exception'REFUND_PROCESSING_FORBIDDEN';end if;
 if nullif(trim(p_reason),'')is null then raise exception'REFUND_FAILURE_REASON_REQUIRED';end if;
 select * into rr from refund_requests where id=p_refund_id for update;if not found then raise exception'REFUND_NOT_FOUND';end if;
 if rr.status='processed'then raise exception'REFUND_ALREADY_PROCESSED';end if;if rr.status='cancelled'then raise exception'REFUND_NOT_PENDING';end if;
 insert into refund_attempts(refund_request_id,status,reason,attempted_by)values(rr.id,'failed',trim(p_reason),p_staff_user_id);
 update refund_requests set status='failed'where id=rr.id;
 select count(*)into v_attempts from refund_attempts where refund_request_id=rr.id;
 insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)values(p_staff_user_id,'fail_refund','refund_request',rr.id::text,jsonb_build_object('status',rr.status),jsonb_build_object('status','failed','reason',trim(p_reason),'attempts',v_attempts));
 return jsonb_build_object('refundStatus','failed','eligibleAmount',rr.eligible_amount,'attempts',v_attempts,'retryable',true);end$function$;

CREATE OR REPLACE FUNCTION public.verify_reservation_deposit(p_payment_id uuid, p_staff_user_id uuid)
 RETURNS TABLE(reservation_id text, reservation_status text, payment_status text, deposit_paid numeric, remaining_balance numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p payments%rowtype;r reservations%rowtype;i invoices%rowtype;h booking_holds%rowtype;actor text;inventory int;reserved int;paid_total numeric(12,2);ln jsonb;lname text;lprice numeric;v_posted numeric:=0;
begin
 perform public.hotel_lock_operating_day();
 select role into actor from user_accounts where id=p_staff_user_id and active;if actor is null or actor<>'owner'then raise exception'PAYMENT_VERIFICATION_FORBIDDEN';end if;
 perform expire_booking_holds();select * into p from payments where id=p_payment_id for update;if not found or p.purpose<>'reservation_deposit'then raise exception'PAYMENT_NOT_FOUND';end if;
 if p.method in('gateway_paymongo','gateway_xendit')then raise exception'GATEWAY_MANUAL_VERIFY_FORBIDDEN';end if;
 select * into r from reservations where id=p.reservation_id for update;select * into i from invoices where id=p.invoice_id for update;select bh.* into h from booking_holds bh where bh.reservation_id=r.id for update;
 if p.status='paid'then return query select r.id,r.status,r.payment_status,coalesce(r.deposit,0),greatest(i.balance,0);return;end if;
 if p.status<>'pending_verification'then raise exception'PAYMENT_NOT_PENDING';end if;
 if h.status<>'payment_submitted'or r.status<>'pending'then raise exception'HOLD_EXPIRED';end if;
 if round(p.amount,2)<>round(r.deposit_required,2)or round(i.amount,2)<>round(r.total,2)then raise exception'PAYMENT_AMOUNT_MISMATCH';end if;
 perform pg_advisory_xact_lock(hashtextextended(lower(r.room_type),0));
 select public.hotel_available_units(r.room_type,r.check_in,r.check_out,r.operational_policy_snapshot,r.id,null,now()) into inventory; reserved:=0;
 if inventory-reserved<=0 then raise exception'ROOM_TYPE_UNAVAILABLE';end if;
 update payments set status='paid',verified_at=now(),received_by=p_staff_user_id where id=p.id;
 select coalesce(sum(amount),0)into paid_total from payments where invoice_id=i.id and status='paid'and purpose<>'refund';
 update invoices set paid=least(paid_total,amount),balance=greatest(amount-paid_total,0),status=case when paid_total>=amount then'paid'else'partial'end where id=i.id;
 update reservations set status='confirmed',deposit=p.amount,payment_status=case when paid_total>=total then'paid'else'partial'end where id=r.id;
 update booking_holds set status='completed'where token=h.token;
 insert into audit_logs(user_id,action,entity_type,entity_id,after_data)values(p_staff_user_id,'verify_reservation_deposit','payment',p.id::text,jsonb_build_object('reservationId',r.id,'amount',p.amount,'reference',p.reference));
 -- Transport booked at checkout is posted here, as its own folio lines, once. The total
 -- already includes transport (create_booking_hold folds it in), so these inserts are
 -- itemization only -- no invoice.amount / reservation.total bump (that would double-count).
 if jsonb_typeof(coalesce(r.transport_lines,'[]'::jsonb))='array'and jsonb_array_length(coalesce(r.transport_lines,'[]'::jsonb))>0 then
  for ln in select e.value from jsonb_array_elements(coalesce(r.transport_lines,'[]'::jsonb))e loop
   lname:=coalesce(ln->>'name','');lprice:=coalesce((ln->>'price')::numeric,0);
   if nullif(trim(lname),'')is null or lprice<=0 then continue;end if;
   if not exists(select 1 from folio_charges where idempotency_key=md5(r.id||'|transport|'||lower(trim(lname)))::uuid)then
    insert into folio_charges(invoice_id,reservation_id,description,category,amount,posted_by,idempotency_key,source,status)
    values(i.id,r.id,trim(lname),'transport',round(lprice,2),p_staff_user_id,md5(r.id||'|transport|'||lower(trim(lname)))::uuid,'transport','posted');
    v_posted:=round(v_posted+lprice,2);
   end if;
  end loop;
  if v_posted>0 then
   perform public.sync_invoice_financials(i.id);
   insert into audit_logs(user_id,action,entity_type,entity_id,after_data)values(p_staff_user_id,'verify_reservation_deposit_transport','reservation',r.id,jsonb_build_object('transportTotal',v_posted));
  end if;
 end if;
 return query select r.id,'confirmed'::text,case when paid_total>=r.total then'paid'::text else'partial'::text end,p.amount,greatest(i.amount-paid_total,0);
end$function$;

CREATE OR REPLACE FUNCTION public.verify_customer_stay_payment(p_payment_id uuid, p_staff_user_id uuid, p_approve boolean, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text;p payments%rowtype;i invoices%rowtype;begin
 perform public.hotel_lock_operating_day();
 select role into actor from user_accounts where id=p_staff_user_id and active;if actor is null or actor<>'owner'then raise exception'PAYMENT_VERIFICATION_FORBIDDEN';end if;
 select * into p from payments where id=p_payment_id for update;if not found or p.purpose<>'stay_payment'then raise exception'PAYMENT_NOT_FOUND';end if;
 if p.status in('paid','failed')then return jsonb_build_object('paymentId',p.id,'status',p.status);end if;if p.status<>'pending_verification'then raise exception'PAYMENT_NOT_PENDING';end if;
 if not p_approve and nullif(trim(p_reason),'')is null then raise exception'REJECTION_REASON_REQUIRED';end if;
 if p_approve then update payments set status='paid',received_by=p_staff_user_id,verified_at=now(),reviewed_by=p_staff_user_id,reviewed_at=now(),decision_reason=null where id=p.id;select * into i from sync_invoice_financials(p.invoice_id);
 else update payments set status='failed',reviewed_by=p_staff_user_id,reviewed_at=now(),decision_reason=trim(p_reason)where id=p.id;end if;
 insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)values(p_staff_user_id,case when p_approve then'verify_customer_stay_payment'else'reject_customer_stay_payment'end,'payment',p.id::text,jsonb_build_object('status',p.status),jsonb_build_object('status',case when p_approve then'paid'else'failed'end,'reason',nullif(trim(p_reason),'')));
 return jsonb_build_object('paymentId',p.id,'status',case when p_approve then'paid'::text else'failed'::text end);end$function$;

CREATE OR REPLACE FUNCTION public.accounting_reject_deposit(p_payment_id uuid, p_staff_user_id uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text;p payments%rowtype;r reservations%rowtype;i invoices%rowtype;begin
 perform public.hotel_lock_operating_day();
 select role into actor from user_accounts where id=p_staff_user_id and active;if actor is null or actor<>'owner'then raise exception'PAYMENT_VERIFICATION_FORBIDDEN';end if;
 if nullif(trim(p_reason),'')is null then raise exception'REJECTION_REASON_REQUIRED';end if;
 select * into p from payments where id=p_payment_id for update;if not found or p.purpose<>'reservation_deposit'then raise exception'PAYMENT_NOT_FOUND';end if;
 if p.status='failed'then return jsonb_build_object('paymentStatus',p.status,'reservationId',p.reservation_id,'reason',p.decision_reason);end if;
 if p.status<>'pending_verification'then raise exception'PAYMENT_NOT_PENDING';end if;
 select * into r from reservations where id=p.reservation_id for update;select * into i from invoices where id=p.invoice_id for update;
 update payments set status='failed',reviewed_by=p_staff_user_id,reviewed_at=now(),decision_reason=trim(p_reason),notes=coalesce(notes,'Deposit proof rejected by financial review')where id=p.id;
 update booking_holds set status='expired'where reservation_id=r.id and status in('active','payment_submitted');
 if r.status='pending'then update reservations set status='cancelled',payment_status='failed',cancellation_reason=coalesce(nullif(trim(p_reason),''),'Reservation deposit could not be verified')where id=r.id;
  update invoices set balance=0,credit_balance=0,status='cancelled'where id=i.id;end if;
 insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)values(p_staff_user_id,'reject_reservation_deposit','payment',p.id::text,jsonb_build_object('status',p.status),jsonb_build_object('status','failed','reservationId',r.id,'reason',trim(p_reason)));
 return jsonb_build_object('paymentStatus','failed','reservationId',r.id,'reservationStatus',case when r.status='pending'then'cancelled'else r.status end,'reason',trim(p_reason));end$function$;


-- ---------------------------------------------------------------------------
-- Account governance: Accounting is no longer an assignable role
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_change_user_role(p_target_user_id uuid, p_role text, p_reason text, p_expected_version integer, p_actor_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text;t user_accounts%rowtype;allowed boolean;active_owners integer;begin
 select role into actor from user_accounts where id=p_actor_user_id and active and not recovery_required;
 if actor is null or actor not in('owner','admin')then raise exception'ADMIN_AUTHORITY_REQUIRED';end if;
 select * into t from user_accounts where id=p_target_user_id for update;
 if not found then raise exception'ACCOUNT_NOT_FOUND';end if;
 if t.auth_version<>p_expected_version then raise exception'ACCOUNT_STALE';end if;
 if t.id=p_actor_user_id then raise exception'SELF_ROLE_CHANGE_FORBIDDEN';end if;
 if nullif(trim(p_reason),'')is null then raise exception'ROLE_CHANGE_REASON_REQUIRED';end if;
 if (t.role='guest')<>(p_role='guest') then raise exception'ROLE_CONVERSION_REQUIRED';end if;
 allowed:=case when actor='owner'then p_role in('owner','admin','manager','front_desk','housekeeping','maintenance','guest')else p_role in('manager','front_desk','housekeeping','maintenance')and t.role not in('owner','admin')end;
 if not allowed then raise exception'PROTECTED_ROLE_FORBIDDEN';end if;
 if t.role='owner'and p_role<>'owner'then select count(*)into active_owners from user_accounts where role='owner'and active and id<>t.id;if active_owners=0 then raise exception'LAST_ACTIVE_OWNER_PROTECTED';end if;end if;
 update user_accounts set role=p_role,auth_version=auth_version+1,updated_at=now()where id=t.id;
 update staff set role=p_role,department=case when p_role='front_desk'then'Front Desk'else initcap(replace(p_role,'_',' '))end where user_id=t.id;
 insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)values(p_actor_user_id,'admin_change_user_role','user_account',t.id::text,jsonb_build_object('role',t.role),jsonb_build_object('role',p_role,'reason',trim(p_reason)));
 return jsonb_build_object('id',t.id,'role',p_role,'version',t.auth_version+1);end$function$;

CREATE OR REPLACE FUNCTION public.admin_create_staff(p_name text, p_email text, p_phone text, p_department text, p_employee_reference text, p_role text, p_reason text, p_idempotency_key uuid, p_actor_user_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text;uid uuid;allowed boolean;begin
 select role into actor from user_accounts where id=p_actor_user_id and active;
 if actor is null or actor not in('owner','admin')then raise exception'ADMIN_AUTHORITY_REQUIRED';end if;
 allowed:=case when actor='owner'then p_role in('owner','admin','manager','front_desk','housekeeping','maintenance')else p_role in('manager','front_desk','housekeeping','maintenance')end;
 if not allowed then raise exception'PROTECTED_ROLE_FORBIDDEN';end if;
 if nullif(trim(p_name),'')is null or nullif(trim(p_email),'')is null or nullif(trim(p_reason),'')is null then raise exception'INVALID_STAFF_ACCOUNT';end if;
 if exists(select 1 from user_accounts where email=lower(trim(p_email)))then raise exception'EMAIL_TAKEN';end if;
 insert into user_accounts(email,name,role,password_hash,active,account_status,recovery_required,phone,department,employee_reference,creation_idempotency_key)
 values(lower(trim(p_email)),trim(p_name),p_role,'recovery-required',false,'inactive',true,nullif(trim(p_phone),''),nullif(trim(p_department),''),nullif(trim(p_employee_reference),''),p_idempotency_key)returning id into uid;
 insert into staff(user_id,name,role,department,status)values(uid,trim(p_name),p_role,nullif(trim(p_department),''),'off_duty');
 insert into audit_logs(user_id,action,entity_type,entity_id,after_data)values(p_actor_user_id,'admin_create_staff','user_account',uid::text,jsonb_build_object('email',lower(trim(p_email)),'role',p_role,'reason',trim(p_reason),'active',false));return uid;
exception when unique_violation then select id into uid from user_accounts where creation_idempotency_key=p_idempotency_key;if uid is null then raise;end if;return uid;end$function$;

CREATE OR REPLACE FUNCTION public.admin_convert_guest_to_staff(p_target_user_id uuid, p_expected_email text, p_role text, p_department text, p_employee_reference text, p_reason text, p_expected_version integer, p_token_hash text, p_expires_at timestamp with time zone, p_actor_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  actor text;
  t user_accounts%rowtype;
  allowed boolean;
  v_department text;
  token_id uuid;
begin
  select role into actor from user_accounts
    where id=p_actor_user_id and active and not recovery_required;
  if actor is null or actor not in('owner','admin') then
    raise exception 'ADMIN_AUTHORITY_REQUIRED';
  end if;

  select * into t from user_accounts where id=p_target_user_id for update;
  if not found then raise exception 'ACCOUNT_NOT_FOUND'; end if;
  if nullif(trim(p_expected_email),'') is null
    or lower(t.email)<>lower(trim(p_expected_email)) then
    raise exception 'ACCOUNT_IDENTITY_MISMATCH';
  end if;
  if p_expected_version is null or t.auth_version<>p_expected_version then raise exception 'ACCOUNT_STALE'; end if;
  if t.id=p_actor_user_id then raise exception 'SELF_ROLE_CHANGE_FORBIDDEN'; end if;
  if t.role<>'guest' then raise exception 'ACCOUNT_NOT_GUEST'; end if;
  if nullif(trim(p_reason),'') is null then raise exception 'ROLE_CHANGE_REASON_REQUIRED'; end if;
  if nullif(trim(p_token_hash),'') is null or length(p_token_hash)<32 or p_expires_at<=now() then
    raise exception 'INVALID_RECOVERY_REQUEST';
  end if;

  allowed:=case when actor='owner'
    then p_role in('owner','admin','manager','front_desk','housekeeping','maintenance')
    else p_role in('manager','front_desk','housekeeping','maintenance')
  end;
  if not coalesce(allowed,false) then raise exception 'PROTECTED_ROLE_FORBIDDEN'; end if;
  if char_length(coalesce(p_department,''))>80 or char_length(coalesce(p_employee_reference,''))>80
    or char_length(p_reason)>500 then raise exception 'INVALID_STAFF_ACCOUNT'; end if;

  -- A current staff identity must never become the owner of historical guest
  -- reservations or finance records. Any hold or reservation is a conflict;
  -- dependent payments, invoices, and refunds are therefore covered too.
  if exists(select 1 from booking_holds where user_id=t.id)
    or exists(select 1 from reservations where user_id=t.id)
    or exists(
      select 1 from reservations r
      join guests g on g.id=r.guest_id
      where g.user_account_id=t.id)
  then raise exception 'GUEST_BUSINESS_HISTORY_CONFLICT'; end if;

  if exists(select 1 from staff where user_id=t.id) then
    raise exception 'STAFF_RECORD_EXISTS';
  end if;

  v_department:=coalesce(nullif(trim(p_department),''),case p_role
    when 'owner' then 'Executive'
    when 'admin' then 'System Administration'
    when 'manager' then 'Management'
    when 'front_desk' then 'Front Desk'
    else initcap(replace(p_role,'_',' ')) end);

  insert into staff(user_id,name,role,department,status)
    values(t.id,t.name,p_role,v_department,'off_duty');

  update account_recovery_tokens set used_at=now()
    where user_id=t.id and used_at is null;
  update auth_otp_challenges set invalidated_at=now()
    where user_id=t.id and consumed_at is null and invalidated_at is null;

  insert into account_recovery_tokens(user_id,token_hash,created_by,expires_at)
    values(t.id,p_token_hash,p_actor_user_id,p_expires_at)
    returning id into token_id;

  update user_accounts set
    role=p_role,
    password_hash='recovery-required',
    active=false,
    account_status='inactive',
    recovery_required=true,
    department=v_department,
    employee_reference=nullif(trim(p_employee_reference),''),
    auth_version=auth_version+1,
    updated_at=now()
  where id=t.id;

  insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)
  values(
    p_actor_user_id,
    'admin_convert_guest_to_staff',
    'user_account',
    t.id::text,
    jsonb_build_object('role',t.role,'active',t.active,'status',t.account_status,'authVersion',t.auth_version),
    jsonb_build_object('role',p_role,'active',false,'status','inactive','recoveryRequired',true,
      'department',v_department,'reason',trim(p_reason),'authVersion',t.auth_version+1)
  );

  return jsonb_build_object('id',t.id,'email',t.email,'role',p_role,
    'status','inactive','recoveryRequired',true,'version',t.auth_version+1,
    'recoveryTokenId',token_id);
end$function$;

CREATE OR REPLACE FUNCTION public.admin_convert_guest_to_staff_with_history(p_target_user_id uuid, p_expected_email text, p_role text, p_department text, p_employee_reference text, p_reason text, p_expected_version integer, p_token_hash text, p_expires_at timestamp with time zone, p_actor_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  actor text;
  t user_accounts%rowtype;
  allowed boolean;
  v_department text;
  v_holds integer;
  v_reservations integer;
  token_id uuid;
begin
  select role into actor from user_accounts
    where id=p_actor_user_id and active and not recovery_required;
  if actor is null or actor<>'owner' then
    raise exception 'OWNER_AUTHORITY_REQUIRED';
  end if;

  select * into t from user_accounts where id=p_target_user_id for update;
  if not found then raise exception 'ACCOUNT_NOT_FOUND'; end if;
  if nullif(trim(p_expected_email),'') is null
    or lower(t.email)<>lower(trim(p_expected_email)) then
    raise exception 'ACCOUNT_IDENTITY_MISMATCH';
  end if;
  if p_expected_version is null or t.auth_version<>p_expected_version then raise exception 'ACCOUNT_STALE'; end if;
  if t.id=p_actor_user_id then raise exception 'SELF_ROLE_CHANGE_FORBIDDEN'; end if;
  if t.role<>'guest' then raise exception 'ACCOUNT_NOT_GUEST'; end if;
  if nullif(trim(p_reason),'') is null then raise exception 'ROLE_CHANGE_REASON_REQUIRED'; end if;
  if nullif(trim(p_token_hash),'') is null or length(p_token_hash)<32 or p_expires_at<=now() then
    raise exception 'INVALID_RECOVERY_REQUEST';
  end if;

  allowed:=p_role in('owner','admin','manager','front_desk','housekeeping','maintenance');
  if not coalesce(allowed,false) then raise exception 'PROTECTED_ROLE_FORBIDDEN'; end if;
  if char_length(coalesce(p_department,''))>80 or char_length(coalesce(p_employee_reference,''))>80
    or char_length(p_reason)>500 then raise exception 'INVALID_STAFF_ACCOUNT'; end if;

  if exists(select 1 from staff where user_id=t.id) then
    raise exception 'STAFF_RECORD_EXISTS';
  end if;

  -- Census, not gate: the carried history is recorded in audit so reviewers
  -- can see exactly what moved with the identity. Nothing is modified.
  select count(*) into v_holds from booking_holds where user_id=t.id;
  select count(*) into v_reservations from reservations r
    where r.user_id=t.id
    or exists(select 1 from guests g where g.id=r.guest_id and g.user_account_id=t.id);

  v_department:=coalesce(nullif(trim(p_department),''),case p_role
    when 'owner' then 'Executive'
    when 'admin' then 'System Administration'
    when 'manager' then 'Management'
    when 'front_desk' then 'Front Desk'
    else initcap(replace(p_role,'_',' ')) end);

  insert into staff(user_id,name,role,department,status,converted_with_guest_history)
    values(t.id,t.name,p_role,v_department,'off_duty',true);

  update account_recovery_tokens set used_at=now()
    where user_id=t.id and used_at is null;
  update auth_otp_challenges set invalidated_at=now()
    where user_id=t.id and consumed_at is null and invalidated_at is null;

  insert into account_recovery_tokens(user_id,token_hash,created_by,expires_at)
    values(t.id,p_token_hash,p_actor_user_id,p_expires_at)
    returning id into token_id;

  update user_accounts set
    role=p_role,
    password_hash='recovery-required',
    active=false,
    account_status='inactive',
    recovery_required=true,
    department=v_department,
    employee_reference=nullif(trim(p_employee_reference),''),
    auth_version=auth_version+1,
    updated_at=now()
  where id=t.id;

  insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)
  values(
    p_actor_user_id,
    'admin_convert_guest_to_staff_with_history',
    'user_account',
    t.id::text,
    jsonb_build_object('role',t.role,'active',t.active,'status',t.account_status,'authVersion',t.auth_version),
    jsonb_build_object('role',p_role,'active',false,'status','inactive','recoveryRequired',true,
      'department',v_department,'reason',trim(p_reason),'authVersion',t.auth_version+1,
      'convertedWithHistory',true,'holdsCarried',v_holds,'reservationsCarried',v_reservations)
  );

  return jsonb_build_object('id',t.id,'email',t.email,'role',p_role,
    'status','inactive','recoveryRequired',true,'version',t.auth_version+1,
    'convertedWithHistory',true,'recoveryTokenId',token_id);
end$function$;


-- ---------------------------------------------------------------------------
-- Approvals, handovers and workforce: Accounting is no longer a department
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.request_manager_approval(p_request_type text, p_related_entity_type text, p_related_entity_id text, p_reservation_id text, p_guest_request_id uuid, p_department text, p_severity text, p_reason text, p_requested_action jsonb, p_staff_user_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text;r reservations%rowtype;g guest_requests%rowtype;aid uuid;normal_result jsonb:='{}'::jsonb;policy jsonb;deposit_paid numeric;normal_refund numeric;v_target text;v_type room_types%rowtype;v_new_out date;v_added numeric;v_conflict boolean;v_nightly jsonb;v_rate numeric;v_target_total numeric;begin
actor := public.hotel_actor(p_staff_user_id, array['front_desk','housekeeping','maintenance']);
if p_request_type is null or nullif(trim(p_reason),'') is null then
  raise exception 'INVALID_APPROVAL_REQUEST';
end if;
if p_severity is null or p_severity not in ('normal','high','critical') then
  raise exception 'INVALID_SEVERITY';
end if;
case p_request_type
  when 'guest_escalation' then
    if actor not in ('front_desk','housekeeping','maintenance') then
      raise exception 'APPROVAL_REQUEST_FORBIDDEN';
    end if;
    select * into g from guest_requests where id = p_guest_request_id for update;
    if not found or (actor <> 'front_desk' and g.department is distinct from actor) then
      raise exception 'GUEST_REQUEST_NOT_FOUND';
    end if;
    if g.approval_status is distinct from 'approved' or g.status not in ('open','in_progress') then
      raise exception 'GUEST_REQUEST_NOT_ESCALATABLE';
    end if;
    if p_reservation_id is not null and p_reservation_id is distinct from g.reservation_id then
      raise exception 'APPROVAL_LINK_MISMATCH';
    end if;
    p_department := g.department;
    p_related_entity_type := 'guest_request';
    p_related_entity_id := g.id::text;
    p_reservation_id := g.reservation_id;
    update guest_requests set severity = p_severity, escalation_status = 'escalated',
      escalated_by = p_staff_user_id, escalated_at = now() where id = g.id;
  when 'refund_exception', 'guest_compensation' then
    if actor <> 'front_desk' then raise exception 'APPROVAL_REQUEST_FORBIDDEN'; end if;
  when 'room_upgrade', 'room_type_exception', 'reservation_modification', 'early_check_in',
       'late_checkout', 'checkout_exception', 'stay_extension' then
    if actor <> 'front_desk' then raise exception 'APPROVAL_REQUEST_FORBIDDEN'; end if;
  else raise exception 'APPROVAL_REQUEST_FORBIDDEN';
end case;
if p_request_type <> 'guest_escalation' then
  if p_reservation_id is null then raise exception 'RESERVATION_REQUIRED'; end if;
  p_department := actor;
  p_related_entity_type := 'reservation';
  p_related_entity_id := p_reservation_id;
  p_guest_request_id := null;
  select * into r from reservations where id = p_reservation_id;
  if not found then raise exception 'RESERVATION_NOT_FOUND'; end if;
  policy := coalesce(r.operational_policy_snapshot, current_operational_policy_snapshot());
  normal_result := jsonb_build_object('reservationStatus',r.status,'roomType',r.room_type,
    'checkIn',r.check_in,'checkOut',r.check_out,'policySnapshot',policy);
end if;
if p_request_type='refund_exception'then
 if r.status not in('cancelled','no_show')then raise exception'REFUND_EXCEPTION_REQUIRES_CLOSURE';end if;
 select coalesce(sum(amount),0)into deposit_paid from payments where reservation_id=r.id and purpose='reservation_deposit'and status='paid';
 select coalesce(max(eligible_amount),0)into normal_refund from refund_requests where reservation_id=r.id and exception_approval_id is null;
 normal_result:=normal_result||jsonb_build_object('settledDeposit',deposit_paid,'normalPolicyRefund',normal_refund);
end if;
if p_request_type='room_type_exception'then
 if nullif(p_requested_action->>'roomType','')is null then raise exception'ROOM_TYPE_EXCEPTION_TYPE_REQUIRED';end if;
 if(p_requested_action->>'roomType')=r.room_type then raise exception'ROOM_TYPE_EXCEPTION_SAME_TYPE';end if;
 if not exists(select 1 from room_types where name=(p_requested_action->>'roomType')and active)then raise exception'ROOM_TYPE_EXCEPTION_TYPE_UNAVAILABLE';end if;
end if;
if p_request_type in('room_type_exception','room_upgrade')then
 -- Financial responsibility derives from the reason code only. Strip any caller-supplied
 -- financial field, validate the code, then stamp the server-computed snapshot that the
 -- Manager reviews and that approval/execution consume verbatim.
 p_requested_action:=p_requested_action-'financials'-'priceDifference'-'waived'-'guest_charge'-'hotel_absorbed_amount'-'financial_responsibility';
 if nullif(p_requested_action->>'reasonCode','')is null then raise exception'ROOM_TYPE_EXCEPTION_REASON_REQUIRED';end if;
 if public.room_type_change_responsibility(p_requested_action->>'reasonCode')is null then raise exception'ROOM_TYPE_EXCEPTION_REASON_INVALID';end if;
 if(p_requested_action->>'reasonCode')='hotel_early_checkin_failure'and r.early_check_in_approved_until is null then raise exception'ROOM_TYPE_EXCEPTION_EARLY_CHECKIN_PRECONDITION';end if;
 v_target:=coalesce(nullif(p_requested_action->>'roomType',''),nullif(p_requested_action->>'requestedRoomType',''));
 select * into v_type from room_types where name=v_target and active;if not found then raise exception'ROOM_TYPE_EXCEPTION_TYPE_UNAVAILABLE';end if;
 select round(coalesce(sum(rate),0),2),case when count(distinct rate)=1 then min(rate)else null end,coalesce(jsonb_agg(jsonb_build_object('date',night,'rate',rate)order by night),'[]'::jsonb)into v_target_total,v_rate,v_nightly from room_nightly_rates(v_type.name,r.check_in,r.check_out);
 p_requested_action:=p_requested_action||jsonb_build_object('financials',jsonb_build_object('reasonCode',p_requested_action->>'reasonCode','responsibility',public.room_type_change_responsibility(p_requested_action->>'reasonCode'),'originalTotal',r.total,'targetRate',v_rate,'nights',(r.check_out-r.check_in),'targetTotal',v_target_total,'nightlyRates',v_nightly,'difference',round(v_target_total-r.total,2)));
end if;
if p_request_type='stay_extension'then
 -- In-house only, later checkout required; every derived figure is server-stamped.
 p_requested_action:=p_requested_action-'stayExtension';
 if r.status<>'checked_in'then raise exception'STAY_EXTENSION_REQUIRES_IN_HOUSE';end if;
 if nullif(p_requested_action->>'requestedCheckOut','')is null or(p_requested_action->>'requestedCheckOut')!~'^\d{4}-\d{2}-\d{2}$'or(p_requested_action->>'requestedCheckOut')::date<=r.check_out then raise exception'STAY_EXTENSION_INVALID_DATE';end if;
 v_new_out:=(p_requested_action->>'requestedCheckOut')::date;
 select * into v_type from room_types where name=r.room_type and active;if not found then raise exception'ROOM_TYPE_UNAVAILABLE';end if;
 select round(coalesce(sum(rate),0),2),case when count(distinct rate)=1 then min(rate)else null end,coalesce(jsonb_agg(jsonb_build_object('date',night,'rate',rate)order by night),'[]'::jsonb)into v_added,v_rate,v_nightly from room_nightly_rates(r.room_type,r.check_out,v_new_out);
 select exists(select 1 from reservation_room_assignments where room_id=r.room_id and reservation_id<>r.id and status='active'and check_in<v_new_out and check_out>r.check_out)or exists(select 1 from reservations where id<>r.id and room_id=r.room_id and status in('confirmed','checked_in')and check_in<v_new_out and check_out>r.check_out)into v_conflict;
 p_requested_action:=p_requested_action||jsonb_build_object('stayExtension',jsonb_build_object('currentCheckOut',r.check_out,'requestedCheckOut',v_new_out,'nights',(v_new_out-r.check_out),'rate',v_rate,'nightlyRates',v_nightly,'additionalAmount',v_added,'projectedTotal',round(r.total+v_added,2),'roomConflict',v_conflict,'roomNumber',r.room_number,'roomType',r.room_type));
end if;
insert into manager_approval_requests(request_type,related_entity_type,related_entity_id,reservation_id,guest_request_id,department,severity,reason,requested_action,normal_policy_result,requested_by)
values(p_request_type,p_related_entity_type,p_related_entity_id,p_reservation_id,p_guest_request_id,lower(trim(p_department)),p_severity,trim(p_reason),coalesce(p_requested_action,'{}'),normal_result,p_staff_user_id)returning id into aid;
insert into audit_logs(user_id,action,entity_type,entity_id,after_data)values(p_staff_user_id,'request_manager_approval','manager_approval',aid::text,jsonb_build_object('type',p_request_type,'reason',trim(p_reason),'relatedEntityId',p_related_entity_id,'actorRole',actor,'department',p_department,'reservationId',p_reservation_id));
return aid;exception when unique_violation then raise exception'APPROVAL_ALREADY_PENDING';end
$function$;

CREATE OR REPLACE FUNCTION public.hotel_handover_list(p_actor uuid, p_archived boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text;result jsonb;begin
 actor:=hotel_actor(p_actor,array['owner','manager','front_desk','housekeeping','maintenance']);
 select jsonb_build_object('items',coalesce(jsonb_agg(to_jsonb(h) order by h.due_at nulls last,h.created_at desc),'[]')) into result
 from (select * from hotel_handovers where archived=p_archived and (assigned_role=actor or created_by=p_actor or actor in('manager','owner')) order by due_at nulls last,created_at desc limit 200) h;
 return result;
end$function$;

CREATE OR REPLACE FUNCTION public.hotel_handover_history(p_id uuid, p_actor uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text;note hotel_handovers%rowtype;begin
 actor:=hotel_actor(p_actor,array['owner','manager','front_desk','housekeeping','maintenance']);
 select * into note from hotel_handovers where id=p_id;
 if not found or not(note.assigned_role=actor or note.created_by=p_actor or actor in('owner','manager')) then raise exception 'HOTEL_FORBIDDEN';end if;
 return coalesce((select jsonb_agg(to_jsonb(history)) from (select a.created_at,u.name actor,a.after_data->>'text' text,a.after_data->>'status' status,a.after_data->>'version' version from audit_logs a left join user_accounts u on u.id=a.user_id where a.entity_type='handover' and a.entity_id=p_id::text and a.action='handover_save' order by a.created_at desc limit 100) history),'[]');
end$function$;

CREATE OR REPLACE FUNCTION public.hotel_handover_save(p_id uuid, p_version integer, p_body jsonb, p_key uuid, p_actor uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text;previous hotel_handovers%rowtype;row hotel_handovers%rowtype;result jsonb;assignee user_accounts%rowtype;entity text:=coalesce(p_id::text,'new');begin
 actor:=hotel_actor(p_actor,array['owner','manager','front_desk','housekeeping','maintenance']);
 result:=hotel_request_result(p_key,'handover',entity,p_actor,p_body);if result is not null then return result;end if;
 if p_id is not null then
  select * into previous from hotel_handovers where id=p_id for update;
  if not found or not(previous.assigned_role=actor or previous.created_by=p_actor or actor in('manager','owner')) then raise exception 'HOTEL_FORBIDDEN';end if;
  if previous.version<>p_version then raise exception 'STALE_VERSION';end if;
 end if;
 if char_length(trim(coalesce(p_body->>'text',''))) not between 3 and 2000 then raise exception 'HANDOVER_TEXT_REQUIRED';end if;
 if p_body->>'assignedRole'='accounting' then raise exception 'INVALID_ASSIGNEE';end if;
 if coalesce(nullif(p_body->>'guestId',''),previous.guest_id) is not null and (actor not in('front_desk','manager','owner') or coalesce(p_body->>'assignedRole','') not in('front_desk','manager')) then raise exception 'CONTACT_LINK_FORBIDDEN';end if;
 if nullif(p_body->>'assignedUser','') is not null then
  select * into assignee from user_accounts where id=(p_body->>'assignedUser')::uuid and active;
  if not found or assignee.role<>p_body->>'assignedRole' then raise exception 'INVALID_ASSIGNEE';end if;
 end if;
 if p_id is null then
  insert into hotel_handovers(text,assigned_role,assigned_user,due_at,reservation_id,room_id,guest_id,task_id,created_by,updated_by)
  values(trim(p_body->>'text'),p_body->>'assignedRole',nullif(p_body->>'assignedUser','')::uuid,nullif(p_body->>'dueAt','')::timestamptz,
   nullif(p_body->>'reservationId',''),nullif(p_body->>'roomId',''),nullif(p_body->>'guestId',''),nullif(p_body->>'taskId',''),p_actor,p_actor) returning * into row;
 else
  update hotel_handovers set text=trim(p_body->>'text'),status=coalesce(p_body->>'status',status),archived=coalesce((p_body->>'archived')::boolean,archived),
   assigned_role=p_body->>'assignedRole',assigned_user=nullif(p_body->>'assignedUser','')::uuid,due_at=nullif(p_body->>'dueAt','')::timestamptz,
   updated_by=p_actor,updated_at=now(),version=version+1 where id=p_id returning * into row;
 end if;
 result:=to_jsonb(row);
 insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data) values(p_actor,'handover_save','handover',row.id::text,to_jsonb(previous),result);
 insert into hotel_operation_requests values(p_key,'handover',entity,p_actor,p_body,result,now());return result;
end$function$;

CREATE OR REPLACE FUNCTION public.submit_shift_handover(p_actor uuid, p_id uuid, p_summary text, p_source_type text, p_source_id text, p_follow_up uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text; dept text; target text; previous shift_handovers%rowtype;
begin
 select role into actor from user_accounts where id=p_actor and active;
 if actor is null or actor not in('manager','front_desk','housekeeping','maintenance') then raise exception 'HANDOVER_FORBIDDEN'; end if;
 select role into target from user_accounts where id=p_follow_up and active;
 if target is null or target not in('manager','front_desk','housekeeping','maintenance') then raise exception 'STAFF_UNAVAILABLE'; end if;
 dept:=case when actor='manager' then target else actor end;
 if actor<>'manager' and target<>actor then raise exception 'HANDOVER_FORBIDDEN'; end if;
 if length(trim(coalesce(p_summary,'')))<3 or length(p_summary)>1000 then raise exception 'INVALID_HANDOVER'; end if;
 if not (
  (p_source_type='reservation' and dept in('front_desk','manager') and exists(select 1 from reservations where id=p_source_id)) or
  (p_source_type='guest_request' and exists(select 1 from guest_requests where id::text=p_source_id and (dept in('manager','front_desk') or department=dept))) or
  (p_source_type='housekeeping' and dept in('housekeeping','manager','front_desk') and exists(select 1 from housekeeping_tasks where id=p_source_id)) or
  (p_source_type='maintenance' and dept in('maintenance','manager','front_desk') and exists(select 1 from maintenance_orders where id=p_source_id)) or
  (p_source_type='cash_shift' and actor='front_desk' and dept='front_desk' and exists(select 1 from cash_shifts where id::text=p_source_id))
 ) then raise exception 'INVALID_HANDOVER_SOURCE'; end if;
 perform pg_advisory_xact_lock(hashtextextended('handover:'||p_id::text,0));
 select * into previous from shift_handovers where id=p_id;
 if found then
  if previous.submitted_by<>p_actor or previous.summary<>trim(p_summary) or previous.source_type<>p_source_type or previous.source_id<>p_source_id or previous.follow_up_user_id<>p_follow_up then raise exception 'HANDOVER_CONFLICT'; end if;
  return previous.id;
 end if;
 insert into shift_handovers(id,department,summary,source_type,source_id,follow_up_user_id,submitted_by) values(p_id,dept,trim(p_summary),p_source_type,p_source_id,p_follow_up,p_actor);
 insert into audit_logs(user_id,action,entity_type,entity_id,after_data) values(p_actor,'handover_submitted','shift_handover',p_id::text,jsonb_build_object('department',dept,'sourceType',p_source_type,'sourceId',p_source_id));
 return p_id;
end$function$;

CREATE OR REPLACE FUNCTION public.act_shift_handover(p_actor uuid, p_id uuid, p_version integer, p_action text, p_resolution text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare h shift_handovers%rowtype; actor text;
begin
 select role into actor from user_accounts where id=p_actor and active;
 select * into h from shift_handovers where id=p_id for update;
 if not found then raise exception 'HANDOVER_NOT_FOUND'; end if;
 if actor is null or (h.follow_up_user_id<>p_actor and actor<>'manager') or actor not in('manager','front_desk','housekeeping','maintenance') then raise exception 'HANDOVER_FORBIDDEN'; end if;
 if h.version<>p_version then raise exception 'HANDOVER_STALE'; end if;
 if p_action='acknowledge' and h.acknowledged_at is null then
  update shift_handovers set acknowledged_at=now(),acknowledged_by=p_actor,version=version+1 where id=p_id;
 elsif p_action='resolve' and h.acknowledged_at is not null and h.resolved_at is null and length(trim(coalesce(p_resolution,''))) between 3 and 500 then
  update shift_handovers set resolved_at=now(),resolution=trim(p_resolution),version=version+1 where id=p_id;
 else raise exception 'INVALID_HANDOVER_TRANSITION'; end if;
 insert into audit_logs(user_id,action,entity_type,entity_id,after_data) values(p_actor,'handover_'||p_action,'shift_handover',p_id::text,jsonb_build_object('resolution',p_resolution));
end$function$;

CREATE OR REPLACE FUNCTION public.hotel_workforce_snapshot(p_actor uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text; result jsonb;
begin
  select role into actor from user_accounts where id=p_actor and active and account_status='active';
  if actor is null or actor not in ('owner','admin','manager','front_desk','housekeeping','maintenance') then raise exception 'WORKFORCE_FORBIDDEN'; end if;
  select jsonb_build_object('generatedAt',now(),'scope',case when actor in ('owner','admin','manager') then 'team' else 'self' end,'canManage',actor in ('owner','admin'),
    'settings',jsonb_build_object('sourceSystem',c.source_system,'propertyId',c.property_id,'autoAssignCheckout',c.auto_assign_checkout,'version',c.version),
    'unassignedCheckoutTasks',case when actor in ('owner','admin','manager','housekeeping') then
      (select count(*) from housekeeping_tasks where source_type='checkout' and status='pending' and assigned_user_id is null) else 0 end,
    'staff',coalesce((select jsonb_agg(jsonb_build_object('userId',u.id,'name',u.name,'role',u.role,'linkId',l.id,'employeeId',l.employee_id,
      'status',hotel_workforce_status(u.id),'shiftStartsAt',a.shift_starts_at,'shiftEndsAt',a.shift_ends_at,
      'observedAt',a.observed_at,'receivedAt',a.received_at,'validUntil',a.valid_until,
      'openTasks',(select count(*) from housekeeping_tasks h where h.assigned_user_id=u.id and h.status in ('pending','assigned','in_progress','deferred'))
    ) order by u.name,u.id) from user_accounts u left join workforce_employee_links l on l.user_id=u.id
      left join workforce_availability a on a.link_id=l.id
      where u.role in ('manager','front_desk','housekeeping','maintenance') and
        (actor in ('owner','admin','manager') or u.id=p_actor)), '[]'::jsonb)) into result
    from workforce_integration_settings c where c.key='default';
  return result;
end $function$;

CREATE OR REPLACE FUNCTION public.hotel_link_workforce_employee(p_actor uuid, p_user uuid, p_employee text, p_link uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c workforce_integration_settings%rowtype; l workforce_employee_links%rowtype;
begin
  if not exists(select 1 from user_accounts where id=p_actor and active and account_status='active' and role in ('owner','admin')) then raise exception 'WORKFORCE_FORBIDDEN'; end if;
  if p_reason is null or length(trim(p_reason)) not between 3 and 500 then raise exception 'WORKFORCE_INVALID_REASON'; end if;
  perform pg_advisory_xact_lock(hashtextextended('haven:workforce:housekeeping',0));
  select * into c from workforce_integration_settings where key='default';
  if not exists(select 1 from user_accounts where id=p_user and role in ('manager','front_desk','housekeeping','maintenance')) then raise exception 'WORKFORCE_INVALID_ACCOUNT'; end if;
  if p_employee is null then
    delete from workforce_employee_links where user_id=p_user and id=p_link returning * into l;
    if not found then raise exception 'WORKFORCE_MAPPING_CONFLICT'; end if;
  else
    if p_link is not null or length(trim(p_employee)) not between 1 and 120 then raise exception 'WORKFORCE_INVALID_EMPLOYEE'; end if;
    insert into workforce_employee_links(user_id,source_system,property_id,employee_id,mapped_by)
      values(p_user,c.source_system,c.property_id,trim(p_employee),p_actor) returning * into l;
  end if;
  insert into audit_logs(user_id,action,entity_type,entity_id,after_data) values(p_actor,
    case when p_employee is null then 'workforce_employee_unlink' else 'workforce_employee_link' end,'workforce_employee_link',l.id::text,
    jsonb_build_object('userId',p_user,'employeeId',l.employee_id,'sourceSystem',l.source_system,'propertyId',l.property_id,'reason',trim(p_reason)));
  return jsonb_build_object('saved',true);
end $function$;

CREATE OR REPLACE FUNCTION public.save_roster_assignment(p_actor uuid, p_staff uuid, p_starts timestamp with time zone, p_ends timestamp with time zone, p_note text, p_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare dept text; previous staff_roster%rowtype;
begin
 if not exists(select 1 from user_accounts where id=p_actor and active and role='manager') then raise exception 'ROSTER_FORBIDDEN'; end if;
 select role into dept from user_accounts where id=p_staff and active and role in('manager','front_desk','housekeeping','maintenance');
 if not found then raise exception 'STAFF_UNAVAILABLE'; end if;
 if p_starts is null or p_ends is null or p_ends<=p_starts or p_ends>p_starts+interval '24 hours' or length(coalesce(p_note,''))>500 or p_id is null then raise exception 'INVALID_ROSTER'; end if;
 perform pg_advisory_xact_lock(hashtextextended('roster:'||p_staff::text,0));
 select * into previous from staff_roster where id=p_id;
 if found then
  if previous.staff_user_id<>p_staff or previous.starts_at<>p_starts or previous.ends_at<>p_ends or previous.note<>coalesce(p_note,'') then raise exception 'ROSTER_CONFLICT'; end if;
  return previous.id;
 end if;
 if exists(select 1 from staff_roster where staff_user_id=p_staff and status='scheduled' and starts_at<p_ends and ends_at>p_starts) then raise exception 'ROSTER_OVERLAP'; end if;
 insert into staff_roster(id,staff_user_id,department,starts_at,ends_at,note,created_by) values(p_id,p_staff,dept,p_starts,p_ends,coalesce(p_note,''),p_actor);
 insert into audit_logs(user_id,action,entity_type,entity_id,after_data) values(p_actor,'roster_scheduled','staff_roster',p_id::text,jsonb_build_object('staffUserId',p_staff,'startsAt',p_starts,'endsAt',p_ends));
 return p_id;
end$function$;

CREATE OR REPLACE FUNCTION public.hotel_receive_workforce_availability(p_event jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c workforce_integration_settings%rowtype; l workforce_employee_links%rowtype;
  receipt workforce_availability_events%rowtype;
  v_event_id uuid; v_source_version bigint; last_version bigint; last_observed timestamptz; observed timestamptz; expires timestamptz; start_at timestamptz; end_at timestamptz;
  result_outcome text:='accepted'; n integer:=0;
begin
  perform pg_advisory_xact_lock(hashtextextended('haven:workforce:housekeeping',0));
  select * into c from workforce_integration_settings where key='default';
  if p_event->>'sourceSystem' is distinct from c.source_system or p_event->>'propertyId' is distinct from c.property_id then raise exception 'WORKFORCE_SOURCE_MISMATCH'; end if;
  if p_event->>'contract' is distinct from 'haven-workforce-v1' then raise exception 'WORKFORCE_INVALID_CONTRACT'; end if;
  v_event_id:=(p_event->>'eventId')::uuid;
  select * into receipt from workforce_availability_events where source_system=c.source_system and property_id=c.property_id and event_id=v_event_id;
  if found then
    if receipt.payload<>p_event then raise exception 'WORKFORCE_EVENT_CONFLICT'; end if;
    return jsonb_build_object('outcome',receipt.outcome,'replayed',true,'assigned',0);
  end if;
  v_source_version:=(p_event->>'version')::bigint;
  observed:=(p_event->>'observedAt')::timestamptz; expires:=(p_event->>'validUntil')::timestamptz;
  start_at:=(p_event->'shift'->>'startsAt')::timestamptz; end_at:=(p_event->'shift'->>'endsAt')::timestamptz;
  if v_event_id is null or v_source_version is null or v_source_version<1 or v_source_version>9007199254740991
    or observed is null or expires is null or observed>now()+interval '1 minute'
    or expires<=observed or expires>observed+interval '15 minutes'
    or jsonb_typeof(p_event->'employmentActive') is distinct from 'boolean'
    or coalesce(p_event->>'attendance','') not in ('clocked_in','clocked_out','on_break','on_leave')
    or coalesce(p_event->>'department','') not in ('manager','front_desk','housekeeping','maintenance')
    or ((start_at is null)<>(end_at is null)) or end_at<=start_at or end_at>start_at+interval '24 hours'
    then raise exception 'WORKFORCE_INVALID_EVENT'; end if;
  select * into l from workforce_employee_links where source_system=c.source_system and property_id=c.property_id and employee_id=p_event->>'employeeId';
  if not found then raise exception 'WORKFORCE_MAPPING_NOT_FOUND'; end if;
  select source_version,(payload->>'observedAt')::timestamptz into last_version,last_observed from workforce_availability_events
    where source_system=c.source_system and property_id=c.property_id and payload->>'employeeId'=l.employee_id and outcome='accepted'
    order by source_version desc limit 1;
  if v_source_version<=last_version then
    if v_source_version=last_version then raise exception 'WORKFORCE_VERSION_CONFLICT'; end if;
    result_outcome:='ignored_stale_version';
  elsif observed<last_observed then
    raise exception 'WORKFORCE_INVALID_OBSERVATION_ORDER';
  else
    insert into workforce_availability(link_id,source_version,event_id,employment_active,department,attendance,shift_starts_at,shift_ends_at,observed_at,valid_until)
    values(l.id,v_source_version,v_event_id,(p_event->>'employmentActive')::boolean,p_event->>'department',p_event->>'attendance',start_at,end_at,observed,expires)
    on conflict(link_id) do update set source_version=excluded.source_version,event_id=excluded.event_id,
      employment_active=excluded.employment_active,department=excluded.department,attendance=excluded.attendance,
      shift_starts_at=excluded.shift_starts_at,shift_ends_at=excluded.shift_ends_at,observed_at=excluded.observed_at,valid_until=excluded.valid_until,received_at=now();
  end if;
  insert into workforce_availability_events(source_system,property_id,event_id,link_id,source_version,payload,outcome)
    values(c.source_system,c.property_id,v_event_id,l.id,v_source_version,p_event,result_outcome);
  if result_outcome='accepted' then n:=hotel_drain_workforce_checkout_queue(); end if;
  return jsonb_build_object('outcome',result_outcome,'replayed',false,'assigned',n);
end $function$;



-- Charge posting: Front Desk (and the Owner). System Admin has no folio authority.
CREATE OR REPLACE FUNCTION public.post_folio_charge(p_reservation_id text, p_description text, p_category text, p_amount numeric, p_idempotency_key uuid, p_staff_user_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare actor text;r reservations%rowtype;i invoices%rowtype;v_cid uuid;v_existing uuid;begin
 perform public.hotel_lock_operating_day();
 if p_idempotency_key is null then raise exception 'IDEMPOTENCY_REQUIRED';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text,1));
 select role into actor from user_accounts where id=p_staff_user_id and active;if actor is null or actor not in('owner','front_desk')then raise exception'CHARGE_POSTING_FORBIDDEN';end if;
 if p_amount<=0 or nullif(trim(p_description),'')is null then raise exception'INVALID_CHARGE';end if;select id into v_existing from folio_charges where idempotency_key=p_idempotency_key;if found then if not exists(select 1 from folio_charges where id=v_existing and reservation_id=p_reservation_id and posted_by=p_staff_user_id and amount=round(p_amount,2) and description=trim(p_description) and category=coalesce(nullif(trim(p_category),''),'incidental')) then raise exception 'IDEMPOTENCY_CONFLICT';end if;return v_existing;end if;
 select * into r from reservations where id=p_reservation_id for update;if not found or r.status<>'checked_in'then raise exception'RESERVATION_NOT_IN_HOUSE';end if;select * into i from invoices where reservation_id=r.id for update;if not found then raise exception'FOLIO_NOT_FOUND';end if;
 insert into folio_charges(invoice_id,reservation_id,description,category,amount,posted_by,idempotency_key,source,source_record_id)
 values(i.id,r.id,trim(p_description),coalesce(nullif(trim(p_category),''),'incidental'),round(p_amount,2),p_staff_user_id,p_idempotency_key,'hotel_operations',r.id)returning id into v_cid;
 update invoices set amount=round(amount+round(p_amount,2),2)where id=i.id;perform sync_invoice_financials(i.id);
 insert into audit_logs(user_id,action,entity_type,entity_id,after_data)values(p_staff_user_id,'post_folio_charge','folio_charge',v_cid::text,jsonb_build_object('reservationId',r.id,'amount',round(p_amount,2),'description',trim(p_description)));return v_cid;end$function$;

commit;
