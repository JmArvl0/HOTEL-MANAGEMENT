-- Stay rules (plan Task 25): minimum stay and closed to arrival.
--
-- A Manager creates a rule, the Owner approves it. Both kinds look at the ARRIVAL date only:
--   min_stay           a guest who checks in on a matching date stays at least min_nights.
--   closed_to_arrival  nobody checks in on a matching date. Guests already staying may stay
--                      through it or check out on it.
--
-- stay_rule_check is the one authority. Online holds and guest date changes ask it. Staff
-- bookings and in-house extensions do not: Front Desk sees a warning and decides.
-- Holds and bookings that already exist are never checked again.
begin;

create table public.stay_rules (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('min_stay','closed_to_arrival')),
  -- Arrival dates, both included.
  start_date date not null,
  end_date date not null,
  -- Same bitmask as room_rate_plans: bit 0 = Monday ... bit 6 = Sunday. 127 = every day.
  days_of_week integer not null default 127 check (days_of_week between 1 and 127),
  -- null means every room type.
  room_type_ids uuid[] check (cardinality(room_type_ids) > 0),
  min_nights integer,
  reason text not null,
  status text not null default 'pending' check (status in ('pending','active','rejected','retired')),
  decision_reason text,
  proposed_by uuid references public.user_accounts(id),
  decided_by uuid references public.user_accounts(id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  constraint stay_rules_sane_range check (end_date between start_date and start_date + 730),
  constraint stay_rules_kind_terms check (case kind
    when 'min_stay' then coalesce(min_nights between 2 and 30, false) else min_nights is null end)
);
create index stay_rules_active on public.stay_rules (start_date, end_date) where (status = 'active');

alter table public.stay_rules enable row level security;
revoke all on public.stay_rules from public, anon, authenticated;
grant all on public.stay_rules to service_role;

-- ---------------------------------------------------------------------------
-- 1. Governance: propose, review, stop. Same authority as rate plans and promo codes.
-- ---------------------------------------------------------------------------
create function public.manager_propose_stay_rule(
  p_kind text, p_start_date date, p_end_date date, p_days_of_week integer,
  p_room_type_ids uuid[], p_min_nights integer, p_reason text, p_actor_user_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare actor text; stay_rule stay_rules%rowtype; types uuid[] := nullif(p_room_type_ids, '{}');
begin
  select role into actor from user_accounts where id = p_actor_user_id and active;
  if actor is distinct from 'manager' then raise exception 'MANAGER_AUTHORITY_REQUIRED'; end if;
  if nullif(trim(p_reason), '') is null or char_length(trim(p_reason)) > 500 or p_end_date < hotel_today() then
    raise exception 'INVALID_STAY_RULE';
  end if;
  if types is not null and (select count(*) from room_types where id = any(types) and active)
    <> (select count(distinct id) from unnest(types) id) then raise exception 'INVALID_STAY_RULE'; end if;
  insert into stay_rules (kind, start_date, end_date, days_of_week, room_type_ids, min_nights, reason, proposed_by)
  values (p_kind, p_start_date, p_end_date, p_days_of_week, types, p_min_nights, trim(p_reason), p_actor_user_id)
  returning * into stay_rule;
  -- A rule whose weekdays never fall inside its dates would look active and do nothing.
  if not exists (select 1 from generate_series(0, stay_rule.end_date - stay_rule.start_date) n
    where stay_rule.days_of_week & (1 << extract(isodow from stay_rule.start_date + n)::integer - 1) <> 0) then
    raise exception 'INVALID_STAY_RULE';
  end if;
  insert into audit_logs (user_id, action, entity_type, entity_id, after_data)
  values (p_actor_user_id, 'propose_stay_rule', 'stay_rule', stay_rule.id::text,
    to_jsonb(stay_rule) - array['id','proposed_by','decided_by','decided_at','decision_reason','created_at']);
  return stay_rule.id;
exception
  when check_violation or not_null_violation then raise exception 'INVALID_STAY_RULE';
end $$;

create function public.admin_review_stay_rule(p_rule_id uuid, p_decision text, p_reason text, p_actor_user_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare actor text; stay_rule stay_rules%rowtype; new_status text;
begin
  select role into actor from user_accounts where id = p_actor_user_id and active;
  if actor is null or actor not in ('owner', 'admin') then raise exception 'ADMIN_AUTHORITY_REQUIRED'; end if;
  if p_decision is null or p_decision not in ('approve', 'reject') or nullif(trim(p_reason), '') is null then
    raise exception 'INVALID_STAY_RULE_REVIEW';
  end if;
  select * into stay_rule from stay_rules where id = p_rule_id for update;
  if not found then raise exception 'STAY_RULE_NOT_FOUND'; end if;
  if stay_rule.status <> 'pending' then raise exception 'STAY_RULE_ALREADY_REVIEWED'; end if;
  if p_decision = 'approve' and stay_rule.end_date < hotel_today() then raise exception 'STAY_RULE_DATES_PASSED'; end if;
  new_status := case p_decision when 'approve' then 'active' else 'rejected' end;
  update stay_rules set status = new_status, decided_by = p_actor_user_id, decided_at = now(),
    decision_reason = trim(p_reason) where id = stay_rule.id;
  insert into audit_logs (user_id, action, entity_type, entity_id, before_data, after_data)
  values (p_actor_user_id, 'review_stay_rule', 'stay_rule', stay_rule.id::text,
    jsonb_build_object('kind', stay_rule.kind, 'status', 'pending'),
    jsonb_build_object('decision', p_decision, 'status', new_status, 'reason', trim(p_reason)));
  return jsonb_build_object('id', stay_rule.id, 'status', new_status);
end $$;

create function public.manager_retire_stay_rule(p_rule_id uuid, p_reason text, p_actor_user_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare actor text; stay_rule stay_rules%rowtype;
begin
  select role into actor from user_accounts where id = p_actor_user_id and active;
  if actor is null or actor not in ('manager', 'owner', 'admin') then raise exception 'STAY_RULE_AUTHORITY_REQUIRED'; end if;
  if nullif(trim(p_reason), '') is null then raise exception 'INVALID_STAY_RULE_REVIEW'; end if;
  select * into stay_rule from stay_rules where id = p_rule_id for update;
  if not found then raise exception 'STAY_RULE_NOT_FOUND'; end if;
  if stay_rule.status not in ('pending', 'active') then raise exception 'STAY_RULE_NOT_RETIRABLE'; end if;
  update stay_rules set status = 'retired', decided_by = p_actor_user_id, decided_at = now(),
    decision_reason = trim(p_reason) where id = stay_rule.id;
  insert into audit_logs (user_id, action, entity_type, entity_id, before_data, after_data)
  values (p_actor_user_id, 'retire_stay_rule', 'stay_rule', stay_rule.id::text,
    jsonb_build_object('kind', stay_rule.kind, 'status', stay_rule.status),
    jsonb_build_object('status', 'retired', 'reason', trim(p_reason)));
  return jsonb_build_object('id', stay_rule.id, 'status', 'retired');
end $$;

-- ---------------------------------------------------------------------------
-- 2. The one authority. lib/stay-rules.ts mirrors it for the calendar and search.
--    The strictest active rule wins: closed to arrival first, then the longest minimum.
-- ---------------------------------------------------------------------------
create function public.stay_rule_arrival(p_room_type text, p_arrival date, out closed boolean, out min_nights integer)
language sql stable security definer set search_path = public as $$
  select coalesce(bool_or(r.kind = 'closed_to_arrival'), false), coalesce(max(r.min_nights), 1)
  from stay_rules r join room_types t on t.name = p_room_type
  where r.status = 'active' and p_arrival between r.start_date and r.end_date
    and r.days_of_week & (1 << extract(isodow from p_arrival)::integer - 1) <> 0
    and (r.room_type_ids is null or t.id = any(r.room_type_ids));
$$;

create function public.stay_rule_check(p_room_type text, p_check_in date, p_check_out date)
returns jsonb language sql stable security definer set search_path = public as $$
  select case
    when a.closed then jsonb_build_object('reason', 'STAY_CLOSED_TO_ARRIVAL', 'detail', p_check_in)
    when a.min_nights > p_check_out - p_check_in then jsonb_build_object('reason', 'STAY_MIN_NIGHTS', 'detail', a.min_nights)
    else jsonb_build_object('ok', true) end
  from stay_rule_arrival(p_room_type, p_check_in) a;
$$;

create function public.stay_rule_enforce(p_room_type text, p_check_in date, p_check_out date)
returns void language plpgsql stable security definer set search_path = public as $$
declare result jsonb := stay_rule_check(p_room_type, p_check_in, p_check_out);
begin
  if result ? 'reason' then raise exception '%:%', result->>'reason', result->>'detail'; end if;
end $$;

-- A guest who edits the details of a live hold keeps the stay that hold already has.
create function public.stay_rule_enforce_hold(p_user uuid, p_details jsonb)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if exists (select 1 from booking_holds h where h.token = (p_details->>'holdToken')::uuid and h.user_id = p_user
    and h.status = 'active' and h.reservation_id is null and h.expires_at > now() and h.room_type = p_details->>'roomType'
    and h.check_in = (p_details->>'checkIn')::date and h.check_out = (p_details->>'checkOut')::date) then return; end if;
  perform stay_rule_enforce(p_details->>'roomType', (p_details->>'checkIn')::date, (p_details->>'checkOut')::date);
end $$;

-- A guest asks to change a booking. The agreed arrival is never taken back, so with the same
-- arrival and room type only a SHORTER stay is checked, and only against the minimum.
-- A new arrival date, or new nights in another room type, is checked like a new booking.
create function public.stay_rule_enforce_change(r reservations, new_in date, new_out date, new_type text)
returns void language plpgsql stable security definer set search_path = public as $$
declare minimum integer;
begin
  if (new_in, new_out) is not distinct from (r.check_in, r.check_out) then return; end if;
  if new_in <> r.check_in or new_type <> r.room_type then
    perform stay_rule_enforce(new_type, new_in, new_out);
  elsif new_out < r.check_out then
    select a.min_nights into minimum from stay_rule_arrival(new_type, new_in) a;
    if minimum > new_out - new_in then raise exception 'STAY_MIN_NIGHTS:%', minimum; end if;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Thin edits to live functions. Each anchor must match exactly once, so a drifted body
--    (KI-003) stops the migration instead of being overwritten.
-- ---------------------------------------------------------------------------
create function pg_temp.stay_rule_patch(p_function regprocedure, p_anchor text, p_replacement text)
returns void language plpgsql as $$
declare definition text := replace(pg_get_functiondef(p_function), chr(13), '');
begin
  if cardinality(string_to_array(definition, p_anchor)) <> 2 then
    raise exception 'Unexpected definition of %: %', p_function, p_anchor;
  end if;
  execute replace(definition, p_anchor, p_replacement);
end $$;

-- Every online hold is created here. The check runs after the replay of an earlier attempt,
-- so a retry still returns its hold.
select pg_temp.stay_rule_patch('public.create_booking_hold_attempt(uuid,uuid,jsonb,boolean)',
  $a$  if p_breakfast_enabled then$a$,
  $b$  perform stay_rule_enforce_hold(p_user,details);
  if p_breakfast_enabled then$b$);

-- Only the guest's own request is checked. Staff who approve or carry it out later are not
-- stopped by a rule added in between.
select pg_temp.stay_rule_patch('public.customer_request_reservation_change(uuid,text,date,date,text,integer,text,text,uuid)',
  $a$  requires_review:=r.check_in-hotel_today(policy)<=policy_days$a$,
  $b$  perform stay_rule_enforce_change(r,cin,cout,room_type_name);
  requires_review:=r.check_in-hotel_today(policy)<=policy_days$b$);

drop function pg_temp.stay_rule_patch(regprocedure, text, text);

do $grants$
declare signature regprocedure;
begin
  for signature in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('manager_propose_stay_rule', 'admin_review_stay_rule', 'manager_retire_stay_rule',
      'stay_rule_arrival', 'stay_rule_check', 'stay_rule_enforce', 'stay_rule_enforce_hold', 'stay_rule_enforce_change') loop
    execute format('revoke all on function %s from public, anon, authenticated', signature);
    execute format('grant execute on function %s to service_role', signature);
  end loop;
end $grants$;

commit;
