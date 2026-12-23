-- Early check-in and late checkout policy (plan Task 26, part 2). Follows 20261221020000. Local; not applied anywhere.
-- Plan and test scenarios: docs/plans/stay-time-policy-implementation-plan.md
--
-- Adds, all EMPTY until the Owner fills them in:
--   * a fee that is a percentage of the night's rate, in two time bands
--   * a cleaning time for each room type, never shorter than the general one
--   * past checkout alerts, and holding only that room once it can no longer be cleaned in time
--   * waivers as a percentage, in part or after the fee is on the bill, and a hold for delays the hotel caused
begin;

create or replace function pg_temp.edit_function(p_name text, p_old text, p_new text) returns void language plpgsql as $$
declare body text;
begin
  select pg_get_functiondef(p.oid) into strict body from pg_proc p where p.pronamespace='public'::regnamespace and p.proname=p_name;
  if (length(body)-length(replace(body,p_old,'')))<>length(p_old) then raise exception 'EDIT_TARGET_CHANGED %',p_name; end if;
  execute replace(body,p_old,p_new);
end $$;

-- ---------------------------------------------------------------------------
-- 1. Settings
-- ---------------------------------------------------------------------------
alter table public.stay_time_rules
  -- 'percent': fee_percent of the night's rate up to fee_first_minutes, then fee_later_percent instead (not on top).
  add column fee_percent numeric(5,2) check (fee_percent > 0 and fee_percent <= 100),
  add column fee_first_minutes integer check (fee_first_minutes between 1 and 1439),
  add column fee_later_percent numeric(5,2) check (fee_later_percent > 0 and fee_later_percent <= 100),
  -- Past checkout alerts, in minutes after the time the guest should leave. Null = no alerts.
  add column escalate_minutes integer check (escalate_minutes between 1 and 1439),
  add column manager_action_minutes integer check (manager_action_minutes between 1 and 1439),
  drop constraint stay_time_rules_fee_mode_check,
  add constraint stay_time_rules_fee_mode_check check (fee_mode in ('none','flat','per_hour','percent')),
  drop constraint stay_time_fee_terms,
  add constraint stay_time_fee_terms check (case
    when coalesce(fee_mode,'none')='none' then fee_code is null and not post_to_bill and num_nonnulls(fee_percent,fee_first_minutes,fee_later_percent)=0
    when fee_mode='percent' then fee_code is null and num_nonnulls(fee_percent,fee_first_minutes,fee_later_percent)=3 and fee_first_minutes>coalesce(free_minutes,0)
    else fee_code is not null and num_nonnulls(fee_percent,fee_first_minutes,fee_later_percent)=0 end),
  add constraint stay_time_alert_terms check (
    num_nonnulls(escalate_minutes,manager_action_minutes) in (0,2) and coalesce(escalate_minutes<manager_action_minutes,true)
    and (kind='late_checkout' or escalate_minutes is null)),
  -- Front Desk never waives. The Manager's limit is now a percentage of the fee.
  drop constraint stay_time_limit_order,
  drop column front_desk_waiver,
  add constraint stay_time_limit_order check (front_desk_minutes <= manager_minutes),
  add constraint stay_time_waiver_percent check (manager_waiver <= 100);

create table public.stay_time_cleaning (
  room_type_id uuid primary key references public.room_types(id) on delete cascade,
  minutes integer not null check (minutes between 1 and 1439),
  -- Set when the Owner records that Housekeeping confirmed the time. Null = provisional.
  confirmed_at timestamptz,
  confirmed_by uuid references public.user_accounts(id),
  version integer not null default 1,
  updated_at timestamptz not null default now()
);

alter table public.stay_time_decisions
  drop constraint stay_time_decisions_fee_outcome_check,
  add constraint stay_time_decisions_fee_outcome_check check (fee_outcome in ('not_set','not_due','no_rate','agreed','waived','waiver_requested','declined')),
  -- The part of fee_amount the guest does not pay. Only the rest goes on the bill.
  add column waived_amount numeric(12,2) not null default 0,
  add constraint stay_time_waived_amount check (waived_amount between 0 and fee_amount),
  -- The room was not ready at the approved time. While fee_hold_at is set, no fee is added until a Manager decides.
  add column fee_hold_note text,
  add column fee_hold_by uuid references public.user_accounts(id),
  add column fee_hold_at timestamptz;

create table public.stay_time_waivers (
  id uuid primary key default gen_random_uuid(),
  decision_id uuid not null references public.stay_time_decisions(id),
  amount numeric(12,2) not null check (amount > 0),
  cause text not null check (cause in ('goodwill','hotel')),
  reason text not null,
  adjustment_id uuid references public.financial_adjustments(id),
  waived_by uuid not null references public.user_accounts(id),
  idempotency_key uuid not null unique,
  created_at timestamptz not null default now()
);
create index stay_time_waivers_decision on public.stay_time_waivers(decision_id);

create table public.stay_time_overstay_decisions (
  id uuid primary key default gen_random_uuid(),
  reservation_id text not null references public.reservations(id),
  -- The time the guest should have left. A new approved time starts a new alert.
  due_at timestamptz not null,
  action text not null check (action in ('more_time','extend','guest_left','check_again')),
  check_again_at timestamptz,
  note text not null,
  decided_by uuid not null references public.user_accounts(id),
  idempotency_key uuid not null unique,
  created_at timestamptz not null default clock_timestamp(),
  constraint stay_time_check_again check ((action='check_again')=(check_again_at is not null))
);
create index stay_time_overstay_stay on public.stay_time_overstay_decisions(reservation_id,due_at,created_at desc);

alter table public.stay_time_cleaning enable row level security;
alter table public.stay_time_waivers enable row level security;
alter table public.stay_time_overstay_decisions enable row level security;
revoke all on public.stay_time_cleaning, public.stay_time_waivers, public.stay_time_overstay_decisions from public, anon, authenticated;
grant all on public.stay_time_cleaning, public.stay_time_waivers, public.stay_time_overstay_decisions to service_role;

-- The general cleaning time is the minimum. Null = not decided, so a room that is needed cannot be kept late.
create function public.stay_time_cleaning_minutes(p_room_type text)
returns integer language sql stable security definer set search_path=public as $$
  select case when t.turnover_minutes is not null then greatest(t.turnover_minutes,
    (select c.minutes from stay_time_cleaning c join room_types rt on rt.id=c.room_type_id where rt.name=p_room_type)) end
  from stay_time_rules t where t.kind='late_checkout'
$$;

create or replace function public.stay_time_settings(p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
  perform hotel_actor(p_actor,array['owner','manager']);
  return jsonb_build_object(
    'rules',(select jsonb_object_agg(t.kind,jsonb_build_object(
      'standardTime',to_char(case t.kind when 'early_check_in' then p.check_in_time else p.check_out_time end,'HH24:MI'),
      'freeMinutes',t.free_minutes,'feeMode',t.fee_mode,'feeCode',t.fee_code,'postToBill',t.post_to_bill,
      'feePercent',t.fee_percent,'feeFirstMinutes',t.fee_first_minutes,'feeLaterPercent',t.fee_later_percent,
      'turnoverMinutes',t.turnover_minutes,'approvalAlwaysRequired',t.approval_always_required,
      'escalateMinutes',t.escalate_minutes,'managerActionMinutes',t.manager_action_minutes,'ruleVersion',t.rule_version,
      'frontDeskMinutes',t.front_desk_minutes,'managerMinutes',t.manager_minutes,'managerWaiver',t.manager_waiver,'limitVersion',t.limit_version))
      from stay_time_rules t cross join hotel_operational_policies p where p.key='default'),
    'fees',coalesce((select jsonb_agg(jsonb_build_object('code',code,'name',name,'unitAmount',unit_amount) order by name)
      from hotel_fee_catalog where active),'[]'::jsonb),
    'roomTypes',coalesce((select jsonb_agg(jsonb_build_object('id',rt.id,'name',rt.name,'minutes',c.minutes,
      'confirmedAt',c.confirmed_at,'confirmedBy',u.name,'version',coalesce(c.version,0)) order by rt.name)
      from room_types rt left join stay_time_cleaning c on c.room_type_id=rt.id left join user_accounts u on u.id=c.confirmed_by
      where rt.active),'[]'::jsonb));
end $$;

drop function public.owner_set_stay_time_rule(text,integer,text,text,boolean,integer,boolean,integer,text,uuid);
create function public.owner_set_stay_time_rule(
  p_kind text, p_free_minutes integer, p_fee_mode text, p_fee_code text, p_post_to_bill boolean,
  p_turnover_minutes integer, p_approval_always_required boolean, p_version integer, p_reason text, p_actor uuid,
  p_fee_percent numeric default null, p_fee_first_minutes integer default null, p_fee_later_percent numeric default null,
  p_escalate_minutes integer default null, p_manager_action_minutes integer default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare old stay_time_rules%rowtype; now_rule stay_time_rules%rowtype;
begin
  perform hotel_actor(p_actor,array['owner']);
  if coalesce(length(btrim(p_reason)),0) not between 3 and 500 then raise exception 'POLICY_REASON_REQUIRED'; end if;
  select * into old from stay_time_rules where kind=p_kind for update;
  if not found then raise exception 'INVALID_STAY_TIME_RULE'; end if;
  if old.rule_version is distinct from p_version then raise exception 'STALE_VERSION'; end if;
  if p_fee_code is not null and not exists(select 1 from hotel_fee_catalog where code=p_fee_code and active) then
    raise exception 'STAY_TIME_FEE_UNAVAILABLE';
  end if;
  update stay_time_rules set free_minutes=p_free_minutes,fee_mode=p_fee_mode,fee_code=p_fee_code,
    fee_percent=p_fee_percent,fee_first_minutes=p_fee_first_minutes,fee_later_percent=p_fee_later_percent,
    post_to_bill=coalesce(p_post_to_bill,false),turnover_minutes=p_turnover_minutes,
    approval_always_required=coalesce(p_approval_always_required,false),
    escalate_minutes=p_escalate_minutes,manager_action_minutes=p_manager_action_minutes,
    rule_version=rule_version+1,updated_at=now() where kind=p_kind returning * into now_rule;
  insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)
  values(p_actor,'stay_time_rule_update','stay_time_rule',p_kind,to_jsonb(old),to_jsonb(now_rule)||jsonb_build_object('reason',btrim(p_reason)));
  return stay_time_settings(p_actor);
exception when check_violation or numeric_value_out_of_range then raise exception 'INVALID_STAY_TIME_RULE';
end $$;

-- Who may approve this. p_waive_percent is the share of the fee being waived, or null.
-- p_no_rate: the fee could not be worked out, so Front Desk cannot let it through alone.
drop function public.stay_time_authority(stay_time_rules,integer,numeric);
create function public.stay_time_authority(p_rule stay_time_rules, p_minutes integer, p_waive_percent numeric, p_no_rate boolean default false)
returns text language sql immutable set search_path=public as $$
  select case
    when p_minutes<=p_rule.front_desk_minutes and p_waive_percent is null and not p_no_rate then 'front_desk'
    -- No Manager limit set: a Manager reviews any time, as before Task 26.
    when (p_rule.manager_minutes is null or p_minutes<=p_rule.manager_minutes)
      and (p_waive_percent is null or p_waive_percent<=p_rule.manager_waiver) then 'manager'
    else 'owner' end
$$;

drop function public.owner_set_stay_time_limits(text,integer,integer,numeric,numeric,integer,text,uuid);
create function public.owner_set_stay_time_limits(
  p_kind text, p_front_desk_minutes integer, p_manager_minutes integer, p_manager_waiver numeric,
  p_version integer, p_reason text, p_actor uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare old stay_time_rules%rowtype; now_rule stay_time_rules%rowtype;
begin
  perform hotel_actor(p_actor,array['owner']);
  if coalesce(length(btrim(p_reason)),0) not between 3 and 500 then raise exception 'POLICY_REASON_REQUIRED'; end if;
  if round(p_manager_waiver,2)<>p_manager_waiver then raise exception 'INVALID_STAY_TIME_LIMITS'; end if;
  select * into old from stay_time_rules where kind=p_kind for update;
  if not found then raise exception 'INVALID_STAY_TIME_LIMITS'; end if;
  if old.limit_version is distinct from p_version then raise exception 'STALE_VERSION'; end if;
  update stay_time_rules set front_desk_minutes=p_front_desk_minutes,manager_minutes=p_manager_minutes,
    manager_waiver=p_manager_waiver,limit_version=limit_version+1,updated_at=now() where kind=p_kind returning * into now_rule;
  -- A waiting request a Manager may no longer approve moves to the Owner, so it cannot get stuck.
  update manager_approval_requests a set authority_level='owner',owner_escalated_at=now(),
    owner_escalation_reason='Above the Manager limit',version=version+1,updated_at=now()
    from stay_time_decisions d
    where d.approval_id=a.id and d.kind=p_kind and a.status='pending' and a.authority_level='manager'
      and stay_time_authority(now_rule,d.minutes,(d.fee_terms->>'waivePercent')::numeric)='owner';
  insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)
  values(p_actor,'stay_time_limits_update','stay_time_rule',p_kind,to_jsonb(old),to_jsonb(now_rule)||jsonb_build_object('reason',btrim(p_reason)));
  return stay_time_settings(p_actor);
exception when check_violation then raise exception 'INVALID_STAY_TIME_LIMITS';
end $$;

-- p_minutes null removes the room type's own time, so the general one applies.
create function public.owner_set_stay_time_cleaning(
  p_room_type_id uuid, p_minutes integer, p_confirmed boolean, p_version integer, p_reason text, p_actor uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare old stay_time_cleaning%rowtype; base integer;
begin
  perform hotel_actor(p_actor,array['owner']);
  if coalesce(length(btrim(p_reason)),0) not between 3 and 500 then raise exception 'POLICY_REASON_REQUIRED'; end if;
  perform 1 from room_types where id=p_room_type_id for update;
  if not found then raise exception 'INVALID_STAY_TIME_CLEANING'; end if;
  select turnover_minutes into base from stay_time_rules where kind='late_checkout' for share;
  select * into old from stay_time_cleaning where room_type_id=p_room_type_id;
  if coalesce(old.version,0) is distinct from p_version then raise exception 'STALE_VERSION'; end if;
  if p_minutes is null then
    delete from stay_time_cleaning where room_type_id=p_room_type_id;
  else
    if base is null or p_minutes<base or p_minutes>1439 then raise exception 'INVALID_STAY_TIME_CLEANING'; end if;
    insert into stay_time_cleaning(room_type_id,minutes,confirmed_at,confirmed_by)
      values(p_room_type_id,p_minutes,case when p_confirmed then now() end,case when p_confirmed then p_actor end)
    on conflict(room_type_id) do update set minutes=excluded.minutes,confirmed_at=excluded.confirmed_at,confirmed_by=excluded.confirmed_by,
      version=stay_time_cleaning.version+1,updated_at=now();
  end if;
  insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)
  values(p_actor,'stay_time_cleaning_update','room_type',p_room_type_id::text,to_jsonb(old),
    jsonb_build_object('minutes',p_minutes,'housekeepingConfirmed',coalesce(p_confirmed,false),'reason',btrim(p_reason)));
  return stay_time_settings(p_actor);
end $$;

-- ---------------------------------------------------------------------------
-- 2. The fee. Room rates already include VAT and service charge, so a percentage of the rate does too:
--    it goes on the bill as it is, and receipts take the tax out from inside it. Nothing is added on top.
-- ---------------------------------------------------------------------------
create or replace function public.stay_time_terms(p_stay reservations, p_kind text, p_time text)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare rule stay_time_rules%rowtype; fee hotel_fee_catalog%rowtype; policy jsonb; tz text;
  standard timestamptz; wanted timestamptz; mins integer; billable integer; quantity integer:=0;
  rate numeric; rate_night date; share numeric; amount numeric:=0; state text;
begin
  select * into rule from stay_time_rules where kind=p_kind;
  if not found or coalesce(p_time,'')!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'INVALID_STAY_TIME'; end if;
  policy:=coalesce(p_stay.operational_policy_snapshot,current_operational_policy_snapshot());
  tz:=coalesce(policy->>'hotelTimezone','Asia/Manila');
  if p_kind='early_check_in' then
    standard:=(p_stay.check_in+coalesce((policy->>'checkInTime')::time,'15:00'::time)) at time zone tz;
    wanted:=(p_stay.check_in+p_time::time) at time zone tz;
    mins:=round(extract(epoch from standard-wanted)/60);
  else
    standard:=(p_stay.check_out+coalesce((policy->>'checkOutTime')::time,'12:00'::time)) at time zone tz;
    wanted:=(p_stay.check_out+p_time::time) at time zone tz;
    mins:=round(extract(epoch from wanted-standard)/60);
  end if;
  if mins<=0 then raise exception 'STAY_TIME_NOT_NEEDED'; end if;
  billable:=greatest(mins-coalesce(rule.free_minutes,0),0);
  if rule.fee_mode='percent' and billable>0 then
    -- First night for an early arrival, last night for a late checkout, after that night's promotion.
    rate_night:=case p_kind when 'early_check_in' then p_stay.check_in else p_stay.check_out-1 end;
    rate:=promo_net_night(p_stay.nightly_rates,rate_night,p_stay.discount_amount,(p_stay.promo_snapshot->>'discountedTo')::date);
    share:=case when mins<=rule.fee_first_minutes then rule.fee_percent else rule.fee_later_percent end;
    amount:=coalesce(greatest(round(rate*share/100,2),0),0);
  elsif rule.fee_mode in('flat','per_hour') then
    select * into fee from hotel_fee_catalog where code=rule.fee_code and active;
    if not found then raise exception 'STAY_TIME_FEE_UNAVAILABLE'; end if;
    quantity:=case when billable=0 then 0 when rule.fee_mode='flat' then 1 else ceil(billable/60.0)::integer end;
    amount:=round(fee.unit_amount*quantity,2);
  end if;
  state:=case when rule.fee_mode is null then 'not_set' when rule.fee_mode='percent' and billable>0 and rate is null then 'no_rate'
    when amount>0 then 'due' else 'not_due' end;
  return jsonb_build_object('standardAt',standard,'requestedFor',wanted,'minutes',mins,'timezone',tz,
    'feeState',state,'feeAmount',amount,'postToBill',rule.post_to_bill and amount>0,
    'fee',jsonb_build_object('freeMinutes',rule.free_minutes,'billableMinutes',billable,'mode',rule.fee_mode)
      ||case when amount<=0 then '{}'::jsonb
        when rule.fee_mode='percent' then jsonb_build_object('name',case p_kind when 'early_check_in' then 'Early check-in fee' else 'Late checkout fee' end,
          'percent',share,'nightlyRate',rate,'night',rate_night,'taxIncluded',true)
        else jsonb_build_object('code',fee.code,'name',fee.name,'unitAmount',fee.unit_amount,'quantity',quantity,'catalogVersion',fee.version) end);
end $$;

select pg_temp.edit_function('front_desk_stay_time_quote',
  '''authority'',stay_time_authority(rule,mins,null),
      ''waiverAuthority'',case when fee>0 then stay_time_authority(rule,mins,fee) end)',
  '''authority'',stay_time_authority(rule,mins,null,terms->>''feeState''=''no_rate''),
      ''waiverAuthority'',case when fee>0 then stay_time_authority(rule,mins,100) end,''managerWaiver'',rule.manager_waiver)');
select pg_temp.edit_function('front_desk_stay_time_quote','''feeAmount'',d.fee_amount,',
  '''feeAmount'',d.fee_amount,''waivedAmount'',d.waived_amount,''feeHeld'',d.fee_hold_at is not null,
      ''canReportDelay'',d.status=''approved'' and d.kind=''early_check_in'' and stay.status=''confirmed'' and d.fee_hold_note is null
        and d.post_to_bill and d.fee_amount>d.waived_amount and now()>=d.requested_for and now()<d.standard_at,');

-- Only the part the guest agreed to pay goes on the bill, and nothing while a Manager is deciding.
select pg_temp.edit_function('stay_time_post_fee','d.fee_outcome<>''agreed'' or d.fee_amount<=0 then return;',
  'd.fee_outcome not in(''agreed'',''waived'') or d.fee_hold_at is not null then return; end if;
  d.fee_amount:=d.fee_amount-d.waived_amount;
  if d.fee_amount<=0 then return;');
select pg_temp.edit_function('stay_time_post_fee','(d.fee_terms->>''name'')||'' × ''||(d.fee_terms->>''quantity'')',
  '(d.fee_terms->>''name'')||case when d.fee_terms ? ''percent'' then '' (''||trim_scale((d.fee_terms->>''percent'')::numeric)||''% of the night''''s rate)'' else '' × ''||(d.fee_terms->>''quantity'') end');

-- ---------------------------------------------------------------------------
-- 3. The request, now with a waiver of part of the fee. The guest agrees to the rest first.
-- ---------------------------------------------------------------------------
do $$
declare body text; edit record;
begin
  body:=pg_get_functiondef('public.front_desk_stay_time_request(text,text,text,text,numeric,text,text,uuid,uuid)'::regprocedure);
  for edit in select * from (values
    ('p_key uuid, p_actor uuid)','p_key uuid, p_actor uuid, p_waive_percent numeric DEFAULT NULL::numeric)'),
    ('aid uuid; outcome text;','aid uuid; outcome text; waived numeric;'),
    ('or d.fee_terms->>''guestAnswer''<>p_guest_answer then',
     'or d.fee_terms->>''guestAnswer''<>p_guest_answer or (d.fee_terms->>''waivePercent'')::numeric is distinct from p_waive_percent then'),
    ('  authority:=stay_time_authority(rule,(terms->>''minutes'')::integer,case when p_guest_answer=''waiver'' then fee end);',
     '  if (p_guest_answer=''waiver'')<>(p_waive_percent is not null) or p_waive_percent<=0 or p_waive_percent>100 or round(p_waive_percent,2)<>p_waive_percent then
    raise exception ''INVALID_STAY_TIME_WAIVER'';
  end if;
  waived:=coalesce(round(fee*p_waive_percent/100,2),0);
  authority:=stay_time_authority(rule,(terms->>''minutes'')::integer,p_waive_percent,terms->>''feeState''=''no_rate'');'),
    ('fee_terms,fee_amount,post_to_bill,','fee_terms,fee_amount,waived_amount,post_to_bill,'),
    ('''guestAnswer'',p_guest_answer),fee,(terms','''guestAnswer'',p_guest_answer,''waivePercent'',p_waive_percent),fee,waived,(terms'),
    ('case when authority=''front_desk'' then ''waived'' else ''waiver_requested'' end','''waiver_requested'''),
    ('case when outcome=''waived'' then p_actor end','null'),
    ('''frontDeskWaiver'',rule.front_desk_waiver,',''),
    ('''feeOutcome'',outcome,''postToBill''','''feeOutcome'',outcome,''waivedAmount'',waived,''postToBill''')
  ) edits(old_text,new_text) loop
    if (length(body)-length(replace(body,edit.old_text,'')))<>length(edit.old_text) then raise exception 'EDIT_TARGET_CHANGED %',edit.old_text; end if;
    body:=replace(body,edit.old_text,edit.new_text);
  end loop;
  drop function public.front_desk_stay_time_request(text,text,text,text,numeric,text,text,uuid,uuid);
  execute body;
end $$;
select pg_temp.edit_function('stay_time_review_guard','case when d.fee_outcome=''waiver_requested'' then d.fee_amount end','(d.fee_terms->>''waivePercent'')::numeric');

-- ---------------------------------------------------------------------------
-- 4. Cleaning time by room type
-- ---------------------------------------------------------------------------
select pg_temp.edit_function('stay_time_blocker','select turnover_minutes into turnover from stay_time_rules where kind=''late_checkout'';',
  'select stay_time_cleaning_minutes(type) into turnover from rooms where id=p_stay.room_id;');
select pg_temp.edit_function('stay_time_apply','(select turnover_minutes from stay_time_rules where kind=''late_checkout'')',
  '(select stay_time_cleaning_minutes(m.type) from reservations r join rooms m on m.id=r.room_id where r.id=d.reservation_id)');

-- ---------------------------------------------------------------------------
-- 5. Past checkout: one list for every screen and for the room count
-- ---------------------------------------------------------------------------
-- Empty until the Owner sets the alert times. Extra time already approved moves due_at.
create function public.stay_time_overstays(p_at timestamptz default now())
returns table(reservation_id text, room_id text, room_type text, due_at timestamptz, minutes integer, stage text)
language sql stable security definer set search_path=public as $$
  select r.id,m.id,m.type,due.at,late.minutes,
    case when late.minutes>=rule.manager_action_minutes then 'manager_needed' when late.minutes>=rule.escalate_minutes then 'escalated' else 'past_checkout' end
  from stay_time_rules rule join hotel_operational_policies p on p.key='default'
  join reservations r on r.status='checked_in'
  left join rooms m on m.id=r.room_id
  cross join lateral (select greatest((r.check_out+coalesce((r.operational_policy_snapshot->>'checkOutTime')::time,p.check_out_time))
    at time zone coalesce(r.operational_policy_snapshot->>'hotelTimezone',p.hotel_timezone),r.late_checkout_until) at) due
  cross join lateral (select floor(extract(epoch from p_at-due.at)/60)::integer minutes) late
  where rule.kind='late_checkout' and rule.escalate_minutes is not null and due.at<=p_at
$$;

-- Rooms that count as taken for one night although no booking covers it: late checkouts, and overstayed rooms
-- once cleaning no longer fits before check-in.
drop function public.stay_time_room_claims();
create function public.stay_time_room_claims(p_at timestamptz default now())
returns table(reservation_id text, room_id text, room_type text, night date, overstay boolean)
language sql stable security definer set search_path=public as $$
  with late as (
    select r.id,m.id room,m.type,r.check_out night
    from reservations r join rooms m on m.id=r.room_id join hotel_operational_policies p on p.key='default'
    where r.status='checked_in' and r.late_checkout_until is not null
      and (r.late_checkout_until at time zone p.hotel_timezone)::date=r.check_out
      and room_is_sellable(m.id,r.check_out,null)
      and not exists(select 1 from stay_time_decisions d where d.reservation_id=r.id and d.kind='late_checkout'
        and d.status='approved' and d.requested_for=r.late_checkout_until
        and d.room_ready_at<=(r.check_out+p.check_in_time) at time zone p.hotel_timezone)
  ), tonight as (
    select o.reservation_id id,o.room_id room,o.room_type type,(p_at at time zone p.hotel_timezone)::date night
    from stay_time_overstays(p_at) o join hotel_operational_policies p on p.key='default'
    where p_at+make_interval(mins=>stay_time_cleaning_minutes(o.room_type))
      >=((p_at at time zone p.hotel_timezone)::date+p.check_in_time) at time zone p.hotel_timezone
  )
  select id,room,type,night,false from late
  union all
  select t.id,t.room,t.type,t.night,true from tonight t
  where room_is_sellable(t.room,t.night,null) and not exists(select 1 from late l where l.id=t.id and l.night=t.night)
$$;

-- An overstay stops new sales only. A guest who already booked or is paying for that night keeps it, so their
-- payment is never refused because someone else stayed too long. The alert shows the conflict instead.
select pg_temp.edit_function('hotel_available_units',
  'from stay_time_room_claims() c
    where c.room_type=p_room_type and c.reservation_id is distinct from p_exclude_reservation',
  'from stay_time_room_claims(p_evaluated_at) c
    where c.room_type=p_room_type and c.reservation_id is distinct from p_exclude_reservation
      and not (c.overstay and (
        exists(select 1 from reservations own where own.id=p_exclude_reservation and own.status in(''pending'',''confirmed'')
          and own.room_type=p_room_type and own.check_in<=c.night and own.check_out>c.night)
        or exists(select 1 from booking_holds own where own.token=p_exclude_hold
          and own.room_type=p_room_type and own.check_in<=c.night and own.check_out>c.night)))');
select pg_temp.edit_function('guest_room_is_free',
  'where c.room_id=p_room and c.night=p_in and c.reservation_id is distinct from p_exclude_reservation',
  'where c.room_id=p_room and c.night=p_in and c.reservation_id is distinct from p_exclude_reservation
        and not (c.overstay and (
          exists(select 1 from reservations own where own.id=p_exclude_reservation and own.status in(''pending'',''confirmed'')
            and own.room_id=p_room and own.check_in<=c.night and own.check_out>c.night)
          or exists(select 1 from booking_holds own where own.token=p_exclude_hold
            and own.selected_room_id=p_room and own.check_in<=c.night and own.check_out>c.night)))');

-- What Front Desk, Managers and the Owner see: guests past checkout, and (Managers and the Owner) recent fees, held ones first.
create function public.stay_time_attention(p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare actor text;
begin
  perform hotel_actor(p_actor,array['front_desk','manager','owner']);
  select role into actor from user_accounts where id=p_actor;
  return jsonb_build_object(
    'overstays',coalesce((select jsonb_agg(jsonb_build_object('reservationId',o.reservation_id,'reference',coalesce(r.confirmation_number,r.id),
      'guestName',r.guest_name,'roomNumber',r.room_number,'dueAt',o.due_at,'minutes',o.minutes,'stage',o.stage,
      'waiting',exists(select 1 from manager_approval_requests a where a.reservation_id=r.id and a.request_type in('late_checkout','stay_extension')
        and (a.status='pending' or (a.status='approved' and a.execution_status='awaiting_execution'))),
      'nextGuest',n.guest_name,
      'roomNeeded',n.id is not null or coalesce(room_is_sellable(o.room_id,t.today,null) and hotel_available_units(o.room_type,t.today,t.today+1,null,r.id)<=0,false),
      'decision',d.body,
      'managerNeeded',o.stage='manager_needed' and (d.body is null or coalesce(d.again<=now(),false))) order by o.due_at,r.id)
      from stay_time_overstays() o join reservations r on r.id=o.reservation_id
      cross join lateral (select hotel_today(current_operational_policy_snapshot()) today) t
      left join lateral (select x.id,x.guest_name from reservations x where x.room_id=o.room_id and x.id<>r.id and x.status in('pending','confirmed')
        and x.check_in<=t.today and x.check_out>t.today order by x.check_in desc limit 1) n on true
      left join lateral (select s.check_again_at again,jsonb_build_object('action',s.action,'checkAgainAt',s.check_again_at,'note',s.note,'by',u.name,'at',s.created_at) body
        from stay_time_overstay_decisions s join user_accounts u on u.id=s.decided_by
        where s.reservation_id=r.id and s.due_at=o.due_at order by s.created_at desc limit 1) d on true),'[]'::jsonb),
    'fees',case when actor='front_desk' then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('decisionId',d.id,'reservationId',r.id,
      'reference',coalesce(r.confirmation_number,r.id),'guestName',r.guest_name,'roomNumber',r.room_number,'requestedFor',d.requested_for,
      'kind',d.kind,'amount',d.fee_amount-d.waived_amount,'held',d.fee_hold_at is not null,'note',d.fee_hold_note,'charged',d.charge_id is not null,'stayStatus',r.status,
      -- The most this person may still waive.
      'waiveLimit',case when actor='owner' then d.fee_amount-d.waived_amount when d.minutes>rule.manager_minutes then 0
        else greatest(least(d.fee_amount-d.waived_amount,trunc(d.fee_amount*coalesce(rule.manager_waiver,0)/100,2)-d.waived_amount),0) end)
      order by d.fee_hold_at nulls last,d.requested_for desc)
      from stay_time_decisions d join reservations r on r.id=d.reservation_id join stay_time_rules rule on rule.kind=d.kind
      where d.status='approved' and d.post_to_bill and d.fee_amount>d.waived_amount and (d.fee_hold_at is not null
        or (r.status in('confirmed','checked_in','checked_out') and r.check_out>=hotel_today(current_operational_policy_snapshot())-7))),'[]'::jsonb) end);
end $$;

-- Records what a Manager decided. It grants nothing: more time still goes through the request, so the fee,
-- limits and room check cannot be skipped. The alert stays until the guest leaves or has a new time.
create function public.manager_stay_time_overstay(
  p_reservation_id text, p_due_at timestamptz, p_action text, p_check_again_at timestamptz, p_note text, p_key uuid, p_actor uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare d stay_time_overstay_decisions%rowtype;
begin
  perform hotel_actor(p_actor,array['manager','owner']);
  if p_key is null or p_action is null or p_action not in('more_time','extend','guest_left','check_again')
    or (p_action='check_again')<>(p_check_again_at is not null) then raise exception 'INVALID_STAY_TIME_OVERSTAY'; end if;
  if coalesce(length(btrim(p_note)),0) not between 3 and 500 then raise exception 'STAY_TIME_REASON_REQUIRED'; end if;
  perform 1 from reservations where id=p_reservation_id for update;
  select * into d from stay_time_overstay_decisions where idempotency_key=p_key;
  if found then
    if d.reservation_id<>p_reservation_id or d.due_at<>p_due_at or d.action<>p_action or d.note<>btrim(p_note) or d.decided_by<>p_actor
      or d.check_again_at is distinct from p_check_again_at then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
    return jsonb_build_object('id',d.id);
  end if;
  if not exists(select 1 from stay_time_overstays() o where o.reservation_id=p_reservation_id and o.due_at=p_due_at) then
    raise exception 'STAY_TIME_OVERSTAY_CHANGED';
  end if;
  if p_check_again_at<=now() or p_check_again_at>now()+interval '12 hours' then raise exception 'INVALID_STAY_TIME_OVERSTAY'; end if;
  insert into stay_time_overstay_decisions(reservation_id,due_at,action,check_again_at,note,decided_by,idempotency_key)
  values(p_reservation_id,p_due_at,p_action,p_check_again_at,btrim(p_note),p_actor,p_key) returning * into d;
  insert into audit_logs(user_id,action,entity_type,entity_id,after_data)
  values(p_actor,'stay_time_overstay_decision','reservation',p_reservation_id,to_jsonb(d)-'idempotency_key');
  return jsonb_build_object('id',d.id);
end $$;

-- ---------------------------------------------------------------------------
-- 6. Delays the hotel caused, and waivers after approval
-- ---------------------------------------------------------------------------
create function public.front_desk_stay_time_delay(p_reservation_id text, p_note text, p_actor uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare d stay_time_decisions%rowtype; stay reservations%rowtype;
begin
  perform hotel_actor(p_actor,array['front_desk']);
  if coalesce(length(btrim(p_note)),0) not between 3 and 500 then raise exception 'STAY_TIME_REASON_REQUIRED'; end if;
  select * into stay from reservations where id=p_reservation_id for update;
  select * into d from stay_time_decisions where reservation_id=p_reservation_id and kind='early_check_in' and status='approved' for update;
  if d.id is null or stay.status<>'confirmed' or d.fee_hold_note is not null or not d.post_to_bill or d.fee_amount<=d.waived_amount
    or now()<d.requested_for or now()>=d.standard_at then raise exception 'STAY_TIME_DELAY_UNAVAILABLE'; end if;
  update stay_time_decisions set fee_hold_note=btrim(p_note),fee_hold_by=p_actor,fee_hold_at=now() where id=d.id;
  insert into audit_logs(user_id,action,entity_type,entity_id,after_data)
  values(p_actor,'stay_time_hotel_delay','reservation',p_reservation_id,jsonb_build_object('decisionId',d.id,'note',btrim(p_note)));
  return jsonb_build_object('id',d.id);
end $$;

-- Arriving after the approved time but before the normal one keeps the agreed fee. From the normal time on there is none.
create or replace function public.stay_time_check_in_fee()
returns trigger language plpgsql security definer set search_path=public as $$
declare d stay_time_decisions%rowtype;
begin
  select * into d from stay_time_decisions where reservation_id=new.id and kind='early_check_in' and status='approved';
  if not found then return null; end if;
  if now()<d.standard_at then perform stay_time_post_fee(d.id,d.requested_by);
  else update stay_time_decisions set fee_hold_at=null where id=d.id and fee_hold_at is not null; end if;
  return null;
end $$;

-- A Manager (or the Owner) waives some or all of an approved fee, or lets a held fee go ahead.
-- This has its own limit: the correction limit and the day-close assignment still apply to every other correction.
create function public.manager_stay_time_fee(
  p_decision_id uuid, p_action text, p_amount numeric, p_cause text, p_reason text, p_key uuid, p_actor uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare actor text; d stay_time_decisions%rowtype; rule stay_time_rules%rowtype; w stay_time_waivers%rowtype; c folio_charges%rowtype;
  folio invoices%rowtype; stay_status text; stay_id text; reversed numeric; aid uuid; held boolean;
begin
  perform hotel_lock_operating_day();
  perform hotel_actor(p_actor,array['manager','owner']);
  select role into actor from user_accounts where id=p_actor;
  if p_key is null or p_action is null or p_action not in('waive','charge') then raise exception 'INVALID_STAY_TIME_WAIVER'; end if;
  if coalesce(length(btrim(p_reason)),0) not between 3 and 500 then raise exception 'STAY_TIME_WAIVER_REASON_REQUIRED'; end if;
  select reservation_id into stay_id from stay_time_decisions where id=p_decision_id;
  select status into stay_status from reservations where id=stay_id for update;
  select * into d from stay_time_decisions where id=p_decision_id for update;
  if not found or d.status<>'approved' then raise exception 'STAY_TIME_FEE_CHANGED'; end if;
  held:=d.fee_hold_at is not null;

  if p_action='charge' then
    if not held then raise exception 'STAY_TIME_FEE_CHANGED'; end if;
    if stay_status not in('confirmed','checked_in') then raise exception 'STAY_TIME_FEE_TOO_LATE'; end if;
    update stay_time_decisions set fee_hold_at=null where id=d.id;
    if stay_status='checked_in' then perform stay_time_post_fee(d.id,p_actor); end if;
    insert into audit_logs(user_id,action,entity_type,entity_id,after_data)
    values(p_actor,'stay_time_fee_kept','reservation',d.reservation_id,jsonb_build_object('decisionId',d.id,'reason',btrim(p_reason)));
    return jsonb_build_object('id',d.id,'remaining',d.fee_amount-d.waived_amount);
  end if;

  select * into w from stay_time_waivers where idempotency_key=p_key;
  if found then
    if w.decision_id<>d.id or w.amount is distinct from p_amount or w.cause is distinct from p_cause or w.reason<>btrim(p_reason) or w.waived_by<>p_actor then
      raise exception 'IDEMPOTENCY_CONFLICT';
    end if;
    return jsonb_build_object('id',d.id,'remaining',d.fee_amount-d.waived_amount);
  end if;
  if p_cause is null or p_cause not in('goodwill','hotel') or p_amount is null or p_amount<=0 or round(p_amount,2)<>p_amount then raise exception 'INVALID_STAY_TIME_WAIVER'; end if;
  if d.fee_outcome not in('agreed','waived') or p_amount>d.fee_amount-d.waived_amount then raise exception 'STAY_TIME_FEE_CHANGED'; end if;
  select * into rule from stay_time_rules where kind=d.kind for share;
  if actor<>'owner' and stay_time_authority(rule,d.minutes,(d.waived_amount+p_amount)*100/d.fee_amount)='owner' then raise exception 'STAY_TIME_OWNER_REQUIRED'; end if;

  if d.charge_id is not null then
    select * into c from folio_charges where id=d.charge_id for update;
    select coalesce(sum(amount),0) into reversed from financial_adjustments where source_charge_id=c.id and transaction_type='reversal';
    if p_amount>round(c.amount-reversed,2) then raise exception 'STAY_TIME_FEE_CHANGED'; end if;
    select * into folio from invoices where id=c.invoice_id for update;
    -- Same entries as accounting_reverse_charge, so the bill keeps the charge and shows what was taken off.
    insert into financial_adjustments(invoice_id,reservation_id,transaction_type,direction,amount,reason,source_charge_id,created_by,idempotency_key)
    values(folio.id,d.reservation_id,'reversal','credit',p_amount,btrim(p_reason),c.id,p_actor,p_key) returning id into aid;
    update folio_charges set status=case when round(reversed+p_amount,2)>=round(c.amount,2) then 'reversed' else 'partially_reversed' end where id=c.id;
    update invoices set amount=greatest(round(folio.amount-p_amount,2),0) where id=folio.id;
    perform sync_invoice_financials(folio.id);
  end if;
  insert into stay_time_waivers(decision_id,amount,cause,reason,adjustment_id,waived_by,idempotency_key)
  values(d.id,p_amount,p_cause,btrim(p_reason),aid,p_actor,p_key);
  update stay_time_decisions set waived_amount=waived_amount+p_amount,fee_outcome='waived',waived_by=p_actor,waiver_reason=btrim(p_reason),fee_hold_at=null
    where id=d.id returning * into d;
  -- What is left of a held fee goes on the bill now, or at check-in if the guest has not arrived.
  if held and stay_status='checked_in' then perform stay_time_post_fee(d.id,p_actor); end if;
  insert into audit_logs(user_id,action,entity_type,entity_id,after_data)
  values(p_actor,'stay_time_fee_waive','reservation',d.reservation_id,jsonb_build_object('decisionId',d.id,'amount',p_amount,'cause',p_cause,
    'reason',btrim(p_reason),'adjustmentId',aid,'remaining',d.fee_amount-d.waived_amount));
  return jsonb_build_object('id',d.id,'remaining',d.fee_amount-d.waived_amount);
end $$;

do $$declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace='public'::regnamespace
    and (p.proname like 'stay\_time\_%' or p.proname like '%\_stay\_time\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role',f);
  end loop;
end$$;
grant execute on function public.stay_time_settings(uuid), public.stay_time_room_claims(timestamptz), public.stay_time_overstays(timestamptz),
  public.stay_time_attention(uuid), public.front_desk_stay_time_delay(text,text,uuid),
  public.manager_stay_time_overstay(text,timestamptz,text,timestamptz,text,uuid,uuid), public.manager_stay_time_fee(uuid,text,numeric,text,text,uuid,uuid),
  public.owner_set_stay_time_rule(text,integer,text,text,boolean,integer,boolean,integer,text,uuid,numeric,integer,numeric,integer,integer),
  public.owner_set_stay_time_limits(text,integer,integer,numeric,integer,text,uuid),
  public.owner_set_stay_time_cleaning(uuid,integer,boolean,integer,text,uuid),
  public.front_desk_stay_time_quote(text,text,text,uuid),
  public.front_desk_stay_time_request(text,text,text,text,numeric,text,text,uuid,uuid,numeric) to service_role;

notify pgrst, 'reload schema';
commit;
