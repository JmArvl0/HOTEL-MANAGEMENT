-- Promo codes (plan Task 24).
--
-- A Manager creates a code, the Owner approves it, and a guest may use one code per
-- booking. The discount applies to the room charge only.
--
-- Money model: booking_holds.subtotal and nightly_rates stay GROSS, so the rate check at
-- payment (RATE_CHANGED) and every rate report keep their meaning. discount_amount is the
-- frozen reduction and total is already net of it, so deposits, invoices and receipts,
-- which all start from total, need no change.
--
-- A use is never stored as a counter. It is a live hold, a submitted payment or a
-- confirmed booking carrying the code (promo_code_uses), so an expired or cancelled hold
-- gives its use back by itself. A confirmed booking keeps its use if cancelled later.
begin;

create table public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null check (code ~ '^[A-Z0-9][A-Z0-9-]{2,19}$'),
  discount_type text not null check (discount_type in ('percent','fixed')),
  discount_value numeric(12,2) not null,
  -- Both windows include their first and last day. The stay window is about nights slept.
  book_from date not null,
  book_to date not null,
  stay_from date not null,
  stay_to date not null,
  -- null means every room type.
  room_type_ids uuid[] check (cardinality(room_type_ids) > 0),
  min_nights integer check (min_nights between 1 and 365),
  min_room_amount numeric(12,2) check (min_room_amount > 0),
  max_uses integer check (max_uses > 0),
  max_uses_per_guest integer check (max_uses_per_guest > 0),
  reason text not null,
  status text not null default 'pending' check (status in ('pending','active','rejected','retired')),
  decision_reason text,
  proposed_by uuid references public.user_accounts(id),
  decided_by uuid references public.user_accounts(id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  constraint promo_codes_sane_value check (case discount_type
    when 'percent' then discount_value between 1 and 99 else discount_value > 0 end),
  constraint promo_codes_sane_windows check (book_to >= book_from and stay_to >= stay_from)
);
create unique index promo_codes_one_open on public.promo_codes (code) where (status in ('pending','active'));

alter table public.promo_codes enable row level security;
revoke all on public.promo_codes from public, anon, authenticated;
grant all on public.promo_codes to service_role;

alter table public.booking_holds
  add column promo_code_id uuid references public.promo_codes(id),
  add column promo_snapshot jsonb,
  add column discount_amount numeric(12,2) not null default 0,
  add constraint booking_holds_discount_check check (discount_amount >= 0 and discount_amount <= subtotal);
alter table public.reservations
  add column promo_code_id uuid references public.promo_codes(id),
  add column promo_snapshot jsonb,
  add column discount_amount numeric(12,2) not null default 0,
  add constraint reservations_discount_check check (discount_amount >= 0);
create index booking_holds_promo_code on public.booking_holds (promo_code_id, user_id) where (promo_code_id is not null);
create index reservations_promo_code on public.reservations (promo_code_id) where (promo_code_id is not null);

-- ---------------------------------------------------------------------------
-- 1. Governance: propose, review, retire. Same authority as rate plans.
-- ---------------------------------------------------------------------------
create function public.manager_propose_promo_code(
  p_code text, p_discount_type text, p_discount_value numeric,
  p_book_from date, p_book_to date, p_stay_from date, p_stay_to date,
  p_room_type_ids uuid[], p_min_nights integer, p_min_room_amount numeric,
  p_max_uses integer, p_max_uses_per_guest integer, p_reason text, p_actor_user_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare actor text; promo promo_codes%rowtype; types uuid[] := nullif(p_room_type_ids, '{}');
begin
  select role into actor from user_accounts where id = p_actor_user_id and active;
  if actor is distinct from 'manager' then raise exception 'MANAGER_AUTHORITY_REQUIRED'; end if;
  if nullif(trim(p_reason), '') is null or char_length(trim(p_reason)) > 500
    or p_book_to < hotel_today() or p_stay_to < hotel_today() then raise exception 'INVALID_PROMO_CODE'; end if;
  if types is not null and (select count(*) from room_types where id = any(types) and active)
    <> (select count(distinct id) from unnest(types) id) then raise exception 'INVALID_PROMO_CODE'; end if;
  insert into promo_codes (code, discount_type, discount_value, book_from, book_to, stay_from, stay_to, room_type_ids,
    min_nights, min_room_amount, max_uses, max_uses_per_guest, reason, proposed_by)
  values (upper(trim(p_code)), p_discount_type, round(p_discount_value, 2), p_book_from, p_book_to, p_stay_from, p_stay_to, types,
    p_min_nights, round(p_min_room_amount, 2), p_max_uses, p_max_uses_per_guest, trim(p_reason), p_actor_user_id)
  returning * into promo;
  insert into audit_logs (user_id, action, entity_type, entity_id, after_data)
  values (p_actor_user_id, 'propose_promo_code', 'promo_code', promo.id::text,
    to_jsonb(promo) - array['id','proposed_by','decided_by','decided_at','decision_reason','created_at']);
  return promo.id;
exception
  when unique_violation then raise exception 'PROMO_CODE_IN_USE';
  when check_violation or not_null_violation then raise exception 'INVALID_PROMO_CODE';
end $$;

create function public.admin_review_promo_code(p_promo_id uuid, p_decision text, p_reason text, p_actor_user_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare actor text; promo promo_codes%rowtype; new_status text;
begin
  select role into actor from user_accounts where id = p_actor_user_id and active;
  if actor is null or actor not in ('owner', 'admin') then raise exception 'ADMIN_AUTHORITY_REQUIRED'; end if;
  if p_decision is null or p_decision not in ('approve', 'reject') or nullif(trim(p_reason), '') is null then
    raise exception 'INVALID_PROMO_CODE_REVIEW';
  end if;
  select * into promo from promo_codes where id = p_promo_id for update;
  if not found then raise exception 'PROMO_CODE_NOT_FOUND'; end if;
  if promo.status <> 'pending' then raise exception 'PROMO_CODE_ALREADY_REVIEWED'; end if;
  if p_decision = 'approve' and least(promo.book_to, promo.stay_to) < hotel_today() then raise exception 'PROMO_CODE_DATES_PASSED'; end if;
  new_status := case p_decision when 'approve' then 'active' else 'rejected' end;
  update promo_codes set status = new_status, decided_by = p_actor_user_id, decided_at = now(),
    decision_reason = trim(p_reason) where id = promo.id;
  insert into audit_logs (user_id, action, entity_type, entity_id, before_data, after_data)
  values (p_actor_user_id, 'review_promo_code', 'promo_code', promo.id::text,
    jsonb_build_object('code', promo.code, 'status', 'pending'),
    jsonb_build_object('decision', p_decision, 'status', new_status, 'reason', trim(p_reason)));
  return jsonb_build_object('id', promo.id, 'status', new_status);
end $$;

-- Stopping a code ends new uses only. Holds and bookings keep their frozen discount.
create function public.manager_retire_promo_code(p_promo_id uuid, p_reason text, p_actor_user_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare actor text; promo promo_codes%rowtype;
begin
  select role into actor from user_accounts where id = p_actor_user_id and active;
  if actor is null or actor not in ('manager', 'owner', 'admin') then raise exception 'PROMO_CODE_AUTHORITY_REQUIRED'; end if;
  if nullif(trim(p_reason), '') is null then raise exception 'INVALID_PROMO_CODE_REVIEW'; end if;
  select * into promo from promo_codes where id = p_promo_id for update;
  if not found then raise exception 'PROMO_CODE_NOT_FOUND'; end if;
  if promo.status not in ('pending', 'active') then raise exception 'PROMO_CODE_NOT_RETIRABLE'; end if;
  update promo_codes set status = 'retired', decided_by = p_actor_user_id, decided_at = now(),
    decision_reason = trim(p_reason) where id = promo.id;
  insert into audit_logs (user_id, action, entity_type, entity_id, before_data, after_data)
  values (p_actor_user_id, 'retire_promo_code', 'promo_code', promo.id::text,
    jsonb_build_object('code', promo.code, 'status', promo.status),
    jsonb_build_object('status', 'retired', 'reason', trim(p_reason)));
  return jsonb_build_object('id', promo.id, 'status', 'retired');
end $$;

-- ---------------------------------------------------------------------------
-- 2. Uses and validation: one rule for the guest preview and for the hold.
-- ---------------------------------------------------------------------------
create function public.promo_code_uses(p_promo_id uuid, p_user uuid default null, p_except_hold uuid default null)
returns integer language sql volatile security definer set search_path = public as $$
  select count(*)::integer from booking_holds h
  where h.promo_code_id = p_promo_id and (p_user is null or h.user_id = p_user) and h.token is distinct from p_except_hold
    and (h.status = 'completed'
      or (h.status = 'active' and h.expires_at > clock_timestamp())
      or (h.status = 'payment_submitted' and not exists (
        select 1 from reservations r where r.id = h.reservation_id and r.status = 'cancelled')));
$$;

create function public.promo_code_check(
  p_code text, p_user uuid, p_room_type text, p_check_in date, p_check_out date, p_room_charge numeric, p_except_hold uuid default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare promo promo_codes%rowtype; today date := hotel_today(); discount numeric;
begin
  -- A pending or rejected code answers exactly like one that does not exist.
  select * into promo from promo_codes where code = upper(trim(p_code)) and status in ('active', 'retired')
    order by (status = 'active') desc, decided_at desc limit 1;
  if not found then return jsonb_build_object('reason', 'PROMO_UNKNOWN'); end if;
  if promo.status = 'retired' or today > promo.book_to then return jsonb_build_object('reason', 'PROMO_ENDED'); end if;
  if today < promo.book_from then return jsonb_build_object('reason', 'PROMO_NOT_STARTED', 'detail', promo.book_from); end if;
  if promo.room_type_ids is not null and not exists (
    select 1 from room_types where name = p_room_type and id = any(promo.room_type_ids)) then
    return jsonb_build_object('reason', 'PROMO_ROOM_TYPE');
  end if;
  if p_check_in < promo.stay_from or p_check_out - 1 > promo.stay_to then return jsonb_build_object('reason', 'PROMO_STAY_DATES'); end if;
  if p_check_out - p_check_in < promo.min_nights then
    return jsonb_build_object('reason', 'PROMO_MIN_NIGHTS', 'detail', promo.min_nights);
  end if;
  if p_room_charge < promo.min_room_amount then
    return jsonb_build_object('reason', 'PROMO_MIN_AMOUNT', 'detail', promo.min_room_amount);
  end if;
  -- The room must still cost something, so total and deposit stay above zero.
  discount := case promo.discount_type when 'percent' then round(p_room_charge * promo.discount_value / 100, 2) else promo.discount_value end;
  if p_room_charge is null or discount <= 0 or discount >= p_room_charge then return jsonb_build_object('reason', 'PROMO_TOO_LARGE'); end if;
  if p_user is not null and promo_code_uses(promo.id, p_user, p_except_hold) >= promo.max_uses_per_guest then
    return jsonb_build_object('reason', 'PROMO_ALREADY_USED');
  end if;
  if promo_code_uses(promo.id, null, p_except_hold) >= promo.max_uses then return jsonb_build_object('reason', 'PROMO_USED_UP'); end if;
  return jsonb_build_object('promoId', promo.id, 'discount', discount, 'snapshot', jsonb_build_object(
    'code', promo.code, 'discountType', promo.discount_type, 'discountValue', promo.discount_value,
    'stayFrom', promo.stay_from, 'stayTo', promo.stay_to, 'roomTypeIds', to_jsonb(promo.room_type_ids),
    'minNights', promo.min_nights, 'minRoomAmount', promo.min_room_amount,
    -- Nights from this date on (a later stay extension) are charged without the discount.
    'discountedTo', p_check_out));
end $$;

-- Read-only answer for the guest page. Nothing is reserved here: the hold checks again.
create function public.preview_promo_code(
  p_code text, p_user uuid, p_room_type text, p_check_in date, p_check_out date, p_hold uuid default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare result jsonb; room_charge numeric; own_hold uuid;
begin
  select round(sum(rate), 2) into room_charge from room_nightly_rates(p_room_type, p_check_in, p_check_out);
  select token into own_hold from booking_holds where token = p_hold and user_id = p_user;
  result := promo_code_check(p_code, p_user, p_room_type, p_check_in, p_check_out, room_charge, own_hold);
  if result ? 'reason' then return result; end if;
  return jsonb_build_object('code', result->'snapshot'->'code', 'discountType', result->'snapshot'->'discountType',
    'discountValue', result->'snapshot'->'discountValue', 'discount', result->'discount', 'roomCharge', room_charge);
end $$;

-- Runs in the hold transaction, after the hold (and any breakfast) is priced.
create function public.promo_apply_to_hold(p_user uuid, p_token uuid, p_code text, p_replaced uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare h booking_holds%rowtype; result jsonb; new_total numeric(12,2); required numeric(12,2);
begin
  select * into h from booking_holds where token = p_token and user_id = p_user
    and status = 'active' and reservation_id is null and promo_code_id is null for update;
  if not found then raise exception 'HOLD_NOT_FOUND'; end if;
  -- Two guests racing for the last use queue here. The count below runs after the wait, so
  -- it sees the other hold. NO KEY UPDATE does not block bookings that only reference the code.
  perform 1 from promo_codes where code = upper(trim(p_code)) and status = 'active' for no key update;
  -- An exact-room hold has already expired the hold it replaces. A room-type hold has not.
  update booking_holds set status = 'expired' where token = p_replaced and token <> p_token and user_id = p_user
    and status = 'active' and reservation_id is null and promo_snapshot->>'code' = upper(trim(p_code));
  result := promo_code_check(p_code, p_user, h.room_type, h.check_in, h.check_out, h.subtotal);
  if result ? 'reason' then raise exception '%', result->>'reason'; end if;
  new_total := round(h.total - (result->>'discount')::numeric, 2);
  required := case h.deposit_policy_snapshot->>'calculationType'
    when 'fixed' then least(new_total, (h.deposit_policy_snapshot->>'fixedAmount')::numeric)
    else round(new_total * (h.deposit_policy_snapshot->>'percentageBasisPoints')::numeric / 10000, 2) end;
  if new_total <= 0 or required is null or required <= 0 then raise exception 'DEPOSIT_AMOUNT_UNAVAILABLE'; end if;
  update booking_holds set promo_code_id = (result->>'promoId')::uuid, promo_snapshot = result->'snapshot',
    discount_amount = (result->>'discount')::numeric, total = new_total, deposit_required = required
  where token = h.token;
end $$;

-- The reservation is created from the hold by the deposit functions. Copy the frozen
-- promo the same way booked amenities and breakfast are copied.
create function public.copy_booked_promo()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.reservation_id is null and new.reservation_id is not null and new.promo_code_id is not null then
    update reservations set promo_code_id = new.promo_code_id, promo_snapshot = new.promo_snapshot,
      discount_amount = new.discount_amount where id = new.reservation_id;
  end if;
  return new;
end $$;
create trigger copy_booked_promo after update of reservation_id on public.booking_holds
  for each row execute function public.copy_booked_promo();

-- ---------------------------------------------------------------------------
-- 3. Changes to a discounted booking.
-- ---------------------------------------------------------------------------
-- The agreed discount never grows. A percent code shrinks with a cheaper stay, so a long
-- discounted stay cannot be shortened into a free one. A change that breaks the code's own
-- terms is refused instead of silently charging the full price.
create function public.promo_amended_discount(r reservations, new_in date, new_out date, new_type uuid, new_lodging numeric)
returns numeric language plpgsql stable security definer set search_path = public as $$
declare terms jsonb := r.promo_snapshot; result numeric;
begin
  if r.promo_code_id is null then return coalesce(r.discount_amount, 0); end if;
  result := least(r.discount_amount, case terms->>'discountType'
    when 'percent' then round(new_lodging * (terms->>'discountValue')::numeric / 100, 2) else r.discount_amount end);
  if new_in < (terms->>'stayFrom')::date or new_out - 1 > (terms->>'stayTo')::date
    or (jsonb_typeof(terms->'roomTypeIds') = 'array' and not terms->'roomTypeIds' ? new_type::text)
    or new_out - new_in < (terms->>'minNights')::integer
    or new_lodging < (terms->>'minRoomAmount')::numeric
    or result >= new_lodging then raise exception 'PROMO_AMENDMENT_UNAVAILABLE'; end if;
  return result;
end $$;

-- The net price of one night for accrual reports. Shares add up to the discount exactly.
create function public.promo_net_night(p_rates jsonb, p_day date, p_discount numeric, p_discounted_to date)
returns numeric language sql stable security definer set search_path = public as $$
  with nights as (
    select coalesce(n->>'date', n->>'night') as day, (n->>'rate')::numeric as rate
    from jsonb_array_elements(coalesce(p_rates, '[]')) n
  ), span as (
    select nullif(sum(rate), 0) as total, sum(rate) filter (where day <= p_day::text) as upto,
      coalesce(sum(rate) filter (where day < p_day::text), 0) as before
    from nights where day < p_discounted_to::text
  )
  select (select rate from nights where day = p_day::text limit 1)
    - case when p_discount > 0 and p_day < p_discounted_to
        then coalesce(round(p_discount * upto / total, 2) - round(p_discount * before / total, 2), 0) else 0 end
  from span;
$$;

-- Manager and Owner list. Money counts bookings that are confirmed or completed.
create function public.promo_code_usage()
returns table (promo_code_id uuid, uses integer, discount_given numeric)
language sql volatile security definer set search_path = public as $$
  select p.id, promo_code_uses(p.id), coalesce((select sum(r.discount_amount) from reservations r
    where r.promo_code_id = p.id and r.status in ('confirmed', 'checked_in', 'checked_out')), 0)
  from promo_codes p;
$$;

-- ---------------------------------------------------------------------------
-- 4. Thin edits to live functions. Each anchor must match exactly once, so a drifted body
--    (KI-003) stops the migration instead of being overwritten.
-- ---------------------------------------------------------------------------
create function pg_temp.promo_patch(p_function regprocedure, p_edits text[])
returns void language plpgsql as $$
declare definition text := replace(pg_get_functiondef(p_function), chr(13), ''); edit integer;
begin
  for edit in 1..array_length(p_edits, 1) loop
    if cardinality(string_to_array(definition, p_edits[edit][1])) <> 2 then
      raise exception 'Unexpected definition of %: %', p_function, p_edits[edit][1];
    end if;
    definition := replace(definition, p_edits[edit][1], p_edits[edit][2]);
  end loop;
  execute definition;
end $$;

-- Every guest hold is created here, so the code is applied once, for all three hold kinds.
select pg_temp.promo_patch('public.create_booking_hold_attempt(uuid,uuid,jsonb,boolean)', array[[
  $a$  insert into booking_hold_attempts values(p_user,p_attempt,fingerprint,created_token);$a$,
  $b$  if nullif(trim(details->>'promoCode'),'') is not null then
    perform promo_apply_to_hold(p_user,created_token,details->>'promoCode',(details->>'holdToken')::uuid);
  end if;
  insert into booking_hold_attempts values(p_user,p_attempt,fingerprint,created_token);$b$
]]);

-- Amendments price from gross nights and then carry the agreed discount.
select pg_temp.promo_patch('public.hotel_reservation_amendment(reservations,date,date,text,integer,text,text,uuid,text,boolean,jsonb)', array[
  [$a$  old_lodging numeric := r.total;$a$,
   $b$  old_discount numeric := coalesce(r.discount_amount,0);
  new_discount numeric := coalesce(r.discount_amount,0);
  old_lodging numeric := r.total+coalesce(r.discount_amount,0);$b$],
  [$a$(reviewed_quote-array['lodgingDelta','nightlyRates'])$a$, $b$(reviewed_quote-array['lodgingDelta','nightlyRates','discountAmount'])$b$],
  [$a$      new_rates:=reviewed_quote->'nightlyRates';$a$,
   $b$      new_rates:=reviewed_quote->'nightlyRates';
      new_discount:=coalesce((reviewed_quote->>'discountAmount')::numeric,old_discount);$b$],
  [$a$if not found then old_lodging:=r.total; old_rates:='[]'::jsonb; end if;$a$,
   $b$if not found then old_lodging:=r.total+old_discount; old_rates:='[]'::jsonb; end if;$b$],
  [$a$      delta:=round(new_lodging-old_lodging,2);$a$,
   $b$      new_discount:=promo_amended_discount(r,new_in,new_out,target_type.id,new_lodging);
      delta:=round((new_lodging-new_discount)-(old_lodging-old_discount),2);$b$],
  [$a$  quote:=quote||jsonb_build_object('lodgingDelta',delta,'nightlyRates',new_rates);$a$,
   $b$  quote:=quote||jsonb_build_object('lodgingDelta',delta,'nightlyRates',new_rates)
    ||case when r.promo_code_id is null then '{}'::jsonb else jsonb_build_object('discountAmount',new_discount) end;$b$],
  [$a$total=round(r.total+delta,2),nightly_rates=new_rates,$a$,
   $b$total=round(r.total+delta,2),nightly_rates=new_rates,discount_amount=new_discount,
        promo_snapshot=r.promo_snapshot||jsonb_build_object('discountedTo',new_out),$b$]
]);

-- A room type change at arrival or mid-stay quotes the new type's full price against the
-- agreed (discounted) total. Keep the agreed discount in the quote the guest accepts.
select pg_temp.promo_patch('public.request_manager_approval(text,text,text,text,uuid,text,text,text,jsonb,uuid)', array[[
  $a$ p_requested_action:=p_requested_action||jsonb_build_object('financials',$a$,
  $b$ v_target_total:=greatest(round(v_target_total-coalesce(r.discount_amount,0),2),0);
 p_requested_action:=p_requested_action||jsonb_build_object('financials',$b$
]]);

-- Night audit room revenue is what the guest pays for the night.
select pg_temp.promo_patch('public.hotel_daily_metrics(date)', array[[
  $a$(select (n->>'rate')::numeric from jsonb_array_elements(coalesce(r.nightly_rates,'[]')) n where coalesce(n->>'date',n->>'night')=p_day::text limit 1) amount$a$,
  $b$promo_net_night(r.nightly_rates,p_day,r.discount_amount,(r.promo_snapshot->>'discountedTo')::date) amount$b$
]]);

-- Checking codes is limited per guest (or network, before sign-in) so codes cannot be guessed.
select pg_temp.promo_patch('public.consume_auth_request_budget(text,text,text)', array[
  [$a$'booking','guest_login')$a$, $b$'booking','guest_login','promo_code')$b$],
  [$a$when 'login' then 10 when 'register' then 4 else 5 end$a$, $b$when 'login' then 10 when 'register' then 4 when 'promo_code' then 20 else 5 end$b$],
  [$a$when 'login' then 60 when 'register' then 20 else 30 end$a$, $b$when 'login' then 60 when 'register' then 20 when 'promo_code' then 60 else 30 end$b$]
]);

drop function pg_temp.promo_patch(regprocedure, text[]);

do $grants$
declare signature regprocedure;
begin
  for signature in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('manager_propose_promo_code', 'admin_review_promo_code', 'manager_retire_promo_code',
      'promo_code_uses', 'promo_code_check', 'preview_promo_code', 'promo_apply_to_hold', 'copy_booked_promo',
      'promo_amended_discount', 'promo_net_night', 'promo_code_usage') loop
    execute format('revoke all on function %s from public, anon, authenticated', signature);
    execute format('grant execute on function %s to service_role', signature);
  end loop;
end $grants$;

commit;
