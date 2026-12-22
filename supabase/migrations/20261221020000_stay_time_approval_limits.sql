-- Early check-in and late checkout limits (plan Task 26). Local; not applied to any hosted database yet.
--
-- Three things stay separate:
--   * Normal times      hotel_operational_policies.check_in_time / check_out_time, frozen per booking.
--   * Fee rules         stay_time_rules: free window, fee and whether it goes on the guest bill.
--   * Approval limits   stay_time_rules: how far each role may go, and what it may waive.
--
-- NOTHING IS DECIDED HERE. Both rows start empty, which means:
--   * Front Desk approves nothing itself. Every request goes to a Manager, as before.
--   * No fee is quoted, and no fee is ever added to a bill.
--   * Only the Owner can waive a fee.
--   * A late checkout is refused when anyone needs the room that night.
--   * A guest who gave an earlier arrival time can still check in once the room is ready, as before.
--
-- front_desk_stay_time_request is the only way to file or approve a request. Requests above the
-- Front Desk limit reuse manager_approval_requests, so review, Owner authority and execution stay
-- where they are. Triggers re-check authority and the room at approval and again at execution.
begin;

create table public.stay_time_rules (
  kind text primary key check (kind in ('early_check_in','late_checkout')),
  -- Fee rule. fee_mode null = not decided, 'none' = the hotel decided there is no fee.
  free_minutes integer check (free_minutes between 0 and 1439),
  fee_mode text check (fee_mode in ('none','flat','per_hour')),
  fee_code text references public.hotel_fee_catalog(code),
  post_to_bill boolean not null default false,
  -- Room rules. turnover_minutes null = refuse when the room is needed that night.
  turnover_minutes integer check (turnover_minutes between 0 and 1439),
  approval_always_required boolean not null default false,
  rule_version integer not null default 1,
  -- Approval limits, in minutes from the normal time. The Owner has no limit.
  front_desk_minutes integer check (front_desk_minutes between 0 and 1439),
  manager_minutes integer check (manager_minutes between 0 and 1439),
  front_desk_waiver numeric(12,2) check (front_desk_waiver between 0 and 10000000),
  manager_waiver numeric(12,2) check (manager_waiver between 0 and 10000000),
  limit_version integer not null default 1,
  updated_at timestamptz not null default now(),
  constraint stay_time_fee_terms check (
    case when coalesce(fee_mode,'none')='none' then fee_code is null and not post_to_bill else fee_code is not null end),
  constraint stay_time_kind_terms check (
    case kind when 'late_checkout' then not approval_always_required else turnover_minutes is null end),
  constraint stay_time_limit_order check (
    front_desk_minutes <= manager_minutes and coalesce(front_desk_waiver,0) <= coalesce(manager_waiver,0))
);
insert into public.stay_time_rules(kind) values ('early_check_in'),('late_checkout');

create table public.stay_time_decisions (
  id uuid primary key default gen_random_uuid(),
  reservation_id text not null references public.reservations(id),
  kind text not null references public.stay_time_rules(kind),
  room_id text,
  room_number text,
  standard_at timestamptz not null,
  requested_for timestamptz not null,
  minutes integer not null check (minutes > 0),
  status text not null check (status in ('approved','escalated','rejected','declined','superseded')),
  -- Exactly what the guest was told, and what they answered.
  fee_outcome text not null check (fee_outcome in ('not_set','not_due','agreed','waived','waiver_requested','declined')),
  fee_terms jsonb not null default '{}'::jsonb,
  fee_amount numeric(12,2) not null default 0 check (fee_amount >= 0),
  post_to_bill boolean not null default false,
  guest_answered_at timestamptz,
  waiver_reason text,
  waived_by uuid references public.user_accounts(id),
  charge_id uuid references public.folio_charges(id),
  -- Set when a late checkout is applied: when the room will be clean. Null = no cleaning time was set.
  -- Kept, so a later rule change cannot take the room from someone who already booked it.
  room_ready_at timestamptz,
  reason text not null,
  -- The limits in force when the request was made.
  limits jsonb not null,
  requested_by uuid not null references public.user_accounts(id),
  decided_by uuid references public.user_accounts(id),
  decided_role text,
  decided_at timestamptz,
  approval_id uuid unique references public.manager_approval_requests(id),
  idempotency_key uuid not null unique,
  created_at timestamptz not null default now()
);
create index stay_time_decisions_stay on public.stay_time_decisions(reservation_id, created_at desc);
create unique index stay_time_one_approved on public.stay_time_decisions(reservation_id, kind) where (status='approved');

alter table public.stay_time_rules enable row level security;
alter table public.stay_time_decisions enable row level security;
revoke all on public.stay_time_rules, public.stay_time_decisions from public, anon, authenticated;
grant all on public.stay_time_rules, public.stay_time_decisions to service_role;

-- early_check_in_approved_until now holds the normal check-in time, so an approval no longer lapses at
-- the minute the guest was told to come. This column holds the time the guest may check in from.
alter table public.reservations add column early_check_in_from timestamptz;

-- ---------------------------------------------------------------------------
-- 1. Settings: read by Owner and Manager, changed by the Owner only (same as the correction limit).
-- ---------------------------------------------------------------------------
create function public.stay_time_settings(p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
  perform hotel_actor(p_actor,array['owner','manager']);
  return jsonb_build_object(
    'rules',(select jsonb_object_agg(t.kind,jsonb_build_object(
      'standardTime',to_char(case t.kind when 'early_check_in' then p.check_in_time else p.check_out_time end,'HH24:MI'),
      'freeMinutes',t.free_minutes,'feeMode',t.fee_mode,'feeCode',t.fee_code,'postToBill',t.post_to_bill,
      'turnoverMinutes',t.turnover_minutes,'approvalAlwaysRequired',t.approval_always_required,'ruleVersion',t.rule_version,
      'frontDeskMinutes',t.front_desk_minutes,'managerMinutes',t.manager_minutes,
      'frontDeskWaiver',t.front_desk_waiver,'managerWaiver',t.manager_waiver,'limitVersion',t.limit_version))
      from stay_time_rules t cross join hotel_operational_policies p where p.key='default'),
    'fees',coalesce((select jsonb_agg(jsonb_build_object('code',code,'name',name,'unitAmount',unit_amount) order by name)
      from hotel_fee_catalog where active),'[]'::jsonb));
end $$;

create function public.owner_set_stay_time_rule(
  p_kind text, p_free_minutes integer, p_fee_mode text, p_fee_code text, p_post_to_bill boolean,
  p_turnover_minutes integer, p_approval_always_required boolean, p_version integer, p_reason text, p_actor uuid)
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
    post_to_bill=coalesce(p_post_to_bill,false),turnover_minutes=p_turnover_minutes,
    approval_always_required=coalesce(p_approval_always_required,false),
    rule_version=rule_version+1,updated_at=now() where kind=p_kind returning * into now_rule;
  insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)
  values(p_actor,'stay_time_rule_update','stay_time_rule',p_kind,to_jsonb(old),to_jsonb(now_rule)||jsonb_build_object('reason',btrim(p_reason)));
  return stay_time_settings(p_actor);
exception when check_violation then raise exception 'INVALID_STAY_TIME_RULE';
end $$;

-- Who may approve this. p_waiver is the fee being waived, or null.
create function public.stay_time_authority(p_rule stay_time_rules, p_minutes integer, p_waiver numeric)
returns text language sql immutable set search_path=public as $$
  select case
    when p_minutes<=p_rule.front_desk_minutes and (p_waiver is null or p_waiver<=p_rule.front_desk_waiver) then 'front_desk'
    -- No Manager limit set: a Manager reviews any time, as before this change.
    when (p_rule.manager_minutes is null or p_minutes<=p_rule.manager_minutes)
      and (p_waiver is null or p_waiver<=p_rule.manager_waiver) then 'manager'
    else 'owner' end
$$;

create function public.owner_set_stay_time_limits(
  p_kind text, p_front_desk_minutes integer, p_manager_minutes integer,
  p_front_desk_waiver numeric, p_manager_waiver numeric, p_version integer, p_reason text, p_actor uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare old stay_time_rules%rowtype; now_rule stay_time_rules%rowtype;
begin
  perform hotel_actor(p_actor,array['owner']);
  if coalesce(length(btrim(p_reason)),0) not between 3 and 500 then raise exception 'POLICY_REASON_REQUIRED'; end if;
  if round(p_front_desk_waiver,2)<>p_front_desk_waiver or round(p_manager_waiver,2)<>p_manager_waiver then
    raise exception 'INVALID_STAY_TIME_LIMITS';
  end if;
  select * into old from stay_time_rules where kind=p_kind for update;
  if not found then raise exception 'INVALID_STAY_TIME_LIMITS'; end if;
  if old.limit_version is distinct from p_version then raise exception 'STALE_VERSION'; end if;
  update stay_time_rules set front_desk_minutes=p_front_desk_minutes,manager_minutes=p_manager_minutes,
    front_desk_waiver=p_front_desk_waiver,manager_waiver=p_manager_waiver,
    limit_version=limit_version+1,updated_at=now() where kind=p_kind returning * into now_rule;
  -- A waiting request a Manager may no longer approve moves to the Owner, so it cannot get stuck.
  update manager_approval_requests a set authority_level='owner',owner_escalated_at=now(),
    owner_escalation_reason='Above the Manager limit',version=version+1,updated_at=now()
    from stay_time_decisions d
    where d.approval_id=a.id and d.kind=p_kind and a.status='pending' and a.authority_level='manager'
      and stay_time_authority(now_rule,d.minutes,case when d.fee_outcome='waiver_requested' then d.fee_amount end)='owner';
  insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)
  values(p_actor,'stay_time_limits_update','stay_time_rule',p_kind,to_jsonb(old),to_jsonb(now_rule)||jsonb_build_object('reason',btrim(p_reason)));
  return stay_time_settings(p_actor);
exception when check_violation then raise exception 'INVALID_STAY_TIME_LIMITS';
end $$;

-- ---------------------------------------------------------------------------
-- 2. The room check. Returns null when the time is safe, otherwise the reason.
-- ---------------------------------------------------------------------------
create function public.stay_time_blocker(p_stay reservations, p_kind text, p_for timestamptz)
returns text language plpgsql stable security definer set search_path=public as $$
declare room rooms%rowtype; policy jsonb; tz text; standard timestamptz; turnover integer; arrival timestamptz;
begin
  policy:=coalesce(p_stay.operational_policy_snapshot,current_operational_policy_snapshot());
  tz:=coalesce(policy->>'hotelTimezone','Asia/Manila');
  if p_kind='early_check_in' then
    if p_stay.status<>'confirmed' then return 'STAY_TIME_NOT_CONFIRMED'; end if;
    standard:=(p_stay.check_in+coalesce((policy->>'checkInTime')::time,'15:00'::time)) at time zone tz;
    if standard<=now() then return 'STAY_TIME_PASSED'; end if;
    select * into room from rooms where id=p_stay.room_id;
    if not found then return 'EARLY_CHECKIN_ROOM_REQUIRED'; end if;
    if room.status<>'available' or room.housekeeping<>'clean' or not coalesce(room.administratively_active,true)
      or maintenance_room_is_blocked(room.id)
      or exists(select 1 from room_discrepancies d where d.room_id=room.id and d.status<>'resolved') then
      return 'EARLY_CHECKIN_NOT_SAFE';
    end if;
    -- Someone else has the room until that morning. An unused booking from last night does not count.
    if exists(select 1 from reservations r where r.room_id=room.id and r.id<>p_stay.id
        and r.check_in<p_stay.check_in and r.check_out>=p_stay.check_in
        and (r.status='checked_in' or (r.status in('confirmed','pending') and hotel_today(policy)<p_stay.check_in)))
      or (hotel_today(policy)<p_stay.check_in and guest_room_has_live_exact_hold(room.id,p_stay.check_in-1,p_stay.check_in)) then
      return 'EARLY_CHECKIN_ROOM_OCCUPIED';
    end if;
    return null;
  end if;

  if p_stay.status<>'checked_in' or p_stay.room_id is null then return 'STAY_TIME_NOT_IN_HOUSE'; end if;
  if p_for<=now() then return 'STAY_TIME_PASSED'; end if;
  standard:=(select (p_stay.check_out+check_in_time) at time zone hotel_timezone from hotel_operational_policies where key='default');
  -- The first guest who needs this room that night, whether booked, assigned or holding it online.
  select min(starts) into arrival from (
    select coalesce(r.early_check_in_from,standard) starts from reservations r
      where r.id<>p_stay.id and r.check_in<=p_stay.check_out and r.check_out>p_stay.check_out
        and (r.room_id=p_stay.room_id or exists(select 1 from reservation_room_assignments a
          where a.reservation_id=r.id and a.room_id=p_stay.room_id and a.status='active'))
        and (r.status in('confirmed','checked_in') or (r.status='pending' and
          (lower(coalesce(r.source,''))<>'website' or r.payment_due_at is null or r.payment_due_at>now())))
    union all
    select standard where guest_room_has_live_exact_hold(p_stay.room_id,p_stay.check_out,p_stay.check_out+1)
    union all
    -- The room type is full that night, so an arrival without a room yet will need this one.
    -- The room's own type counts: an upgraded guest keeps the booked type on the stay.
    select standard from rooms m where m.id=p_stay.room_id and room_is_sellable(m.id,p_stay.check_out,null)
      and hotel_available_units(m.type,p_stay.check_out,p_stay.check_out+1,null,p_stay.id)<=0
  ) needs;
  if arrival is null then return null; end if;
  select turnover_minutes into turnover from stay_time_rules where kind='late_checkout';
  if turnover is null or p_for+make_interval(mins=>turnover)>arrival then return 'LATE_CHECKOUT_CONFLICT'; end if;
  return null;
end $$;

-- The other half of that check. One row for each room a late checkout keeps past the normal check-in
-- time, on the night the next guest would arrive. guest_room_is_free, hotel_available_units (so every
-- booking path) and the website's own room count all read this one list.
create function public.stay_time_room_claims()
returns table(reservation_id text, room_id text, room_type text, night date)
language sql stable security definer set search_path=public as $$
  select r.id,m.id,m.type,r.check_out
  from reservations r join rooms m on m.id=r.room_id join hotel_operational_policies p on p.key='default'
  where r.status='checked_in' and r.late_checkout_until is not null
    and (r.late_checkout_until at time zone p.hotel_timezone)::date=r.check_out
    and room_is_sellable(m.id,r.check_out,null)
    and not exists(select 1 from stay_time_decisions d where d.reservation_id=r.id and d.kind='late_checkout'
      and d.status='approved' and d.requested_for=r.late_checkout_until
      and d.room_ready_at<=(r.check_out+p.check_in_time) at time zone p.hotel_timezone)
$$;

-- Nobody can take the room for the same night afterwards.
create or replace function public.guest_room_is_free(p_room text, p_in date, p_out date, p_exclude_reservation text default null, p_exclude_hold uuid default null)
returns boolean language sql stable security definer set search_path=public as $$
  select room_is_sellable(p_room,p_in,null)
    and not exists (
      select 1 from reservations r
      where r.room_id=p_room and r.id is distinct from p_exclude_reservation
        and r.check_in<p_out and r.check_out>p_in
        and (r.status in ('confirmed','checked_in') or (r.status='pending' and
          (lower(coalesce(r.source,''))<>'website' or r.payment_due_at is null or r.payment_due_at>now())))
    )
    and not exists (
      select 1 from reservation_room_assignments a join reservations r on r.id=a.reservation_id
      where a.room_id=p_room and a.status='active' and a.reservation_id is distinct from p_exclude_reservation
        and a.check_in<p_out and a.check_out>p_in
        and (r.status in ('confirmed','checked_in') or (r.status='pending' and
          (lower(coalesce(r.source,''))<>'website' or r.payment_due_at is null or r.payment_due_at>now())))
    )
    and not exists (
      select 1 from stay_time_room_claims() c
      where c.room_id=p_room and c.night=p_in and c.reservation_id is distinct from p_exclude_reservation
    )
    and not guest_room_has_live_exact_hold(p_room,p_in,p_out,p_exclude_hold);
$$;

-- The lock every booking path takes before it counts rooms: for the booked type, and for the type of
-- the room the guest is really in. Always in the same order, so two desks cannot block each other.
create function public.stay_time_lock_types(p_stay reservations)
returns void language plpgsql security definer set search_path=public as $$
declare locked_type text;
begin
  for locked_type in select distinct lower(t) from (select p_stay.room_type t union all select type from rooms where id=p_stay.room_id) types
    where t is not null order by 1 loop
    perform pg_advisory_xact_lock(hashtextextended(locked_type,0));
  end loop;
end $$;

-- Takes the shared inventory and room locks, so a booking, a hold or another desk cannot slip in between.
create function public.stay_time_lock(p_stay reservations)
returns void language plpgsql security definer set search_path=public as $$
begin
  perform stay_time_lock_types(p_stay);
  if p_stay.room_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_stay.room_id,0));
    perform 1 from rooms where id=p_stay.room_id for update;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. The quote: normal time, distance, fee and who may approve. Nothing is stored.
-- ---------------------------------------------------------------------------
create function public.stay_time_terms(p_stay reservations, p_kind text, p_time text)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare rule stay_time_rules%rowtype; fee hotel_fee_catalog%rowtype; policy jsonb; tz text;
  standard timestamptz; wanted timestamptz; mins integer; billable integer; quantity integer:=0;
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
  if rule.fee_mode in('flat','per_hour') then
    select * into fee from hotel_fee_catalog where code=rule.fee_code and active;
    if not found then raise exception 'STAY_TIME_FEE_UNAVAILABLE'; end if;
    quantity:=case when billable=0 then 0 when rule.fee_mode='flat' then 1 else ceil(billable/60.0)::integer end;
  end if;
  return jsonb_build_object('standardAt',standard,'requestedFor',wanted,'minutes',mins,'timezone',tz,
    'feeState',case when rule.fee_mode is null then 'not_set' when quantity=0 then 'not_due' else 'due' end,
    'feeAmount',case when quantity=0 then 0 else round(fee.unit_amount*quantity,2) end,
    'postToBill',rule.post_to_bill and quantity>0,
    'fee',jsonb_build_object('freeMinutes',rule.free_minutes,'billableMinutes',billable,'mode',rule.fee_mode)
      ||case when quantity=0 then '{}'::jsonb else jsonb_build_object('code',fee.code,'name',fee.name,
        'unitAmount',fee.unit_amount,'quantity',quantity,'catalogVersion',fee.version) end);
end $$;

create function public.front_desk_stay_time_quote(p_reservation_id text, p_kind text, p_time text, p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare stay reservations%rowtype; rule stay_time_rules%rowtype; terms jsonb:='{}'; policy jsonb; mins integer; fee numeric;
begin
  perform hotel_actor(p_actor,array['front_desk']);
  select * into stay from reservations where id=p_reservation_id;
  if not found then raise exception 'RESERVATION_NOT_FOUND'; end if;
  select * into rule from stay_time_rules where kind=p_kind;
  if not found then raise exception 'INVALID_STAY_TIME'; end if;
  policy:=coalesce(stay.operational_policy_snapshot,current_operational_policy_snapshot());
  if p_time is not null then
    terms:=stay_time_terms(stay,p_kind,p_time);mins:=(terms->>'minutes')::integer;fee:=(terms->>'feeAmount')::numeric;
    terms:=terms||jsonb_build_object('blocker',stay_time_blocker(stay,p_kind,(terms->>'requestedFor')::timestamptz),
      'authority',stay_time_authority(rule,mins,null),
      'waiverAuthority',case when fee>0 then stay_time_authority(rule,mins,fee) end);
  end if;
  return terms||jsonb_build_object('kind',p_kind,
    'standardTime',left(case p_kind when 'early_check_in' then coalesce(policy->>'checkInTime','15:00') else coalesce(policy->>'checkOutTime','12:00') end,5),
    'date',case p_kind when 'early_check_in' then stay.check_in else stay.check_out end,'roomNumber',stay.room_number,
    'frontDeskMinutes',rule.front_desk_minutes,
    'history',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'status',d.status,'requestedFor',d.requested_for,
      'feeOutcome',d.fee_outcome,'feeAmount',d.fee_amount,'charged',d.charge_id is not null,'decidedRole',d.decided_role,
      'at',coalesce(d.decided_at,d.created_at)) order by d.created_at desc)
      from stay_time_decisions d where d.reservation_id=stay.id and d.kind=p_kind),'[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------------
-- 4. Applying an approved request
-- ---------------------------------------------------------------------------
create function public.stay_time_post_fee(p_decision_id uuid, p_actor uuid)
returns void language plpgsql security definer set search_path=public as $$
declare d stay_time_decisions%rowtype; folio invoices%rowtype; cid uuid;
begin
  select * into d from stay_time_decisions where id=p_decision_id for update;
  if d.charge_id is not null or not d.post_to_bill or d.fee_outcome<>'agreed' or d.fee_amount<=0 then return; end if;
  select * into folio from invoices where reservation_id=d.reservation_id for update;
  if not found then raise exception 'FOLIO_NOT_FOUND'; end if;
  insert into folio_charges(invoice_id,reservation_id,description,category,amount,posted_by,idempotency_key,source,source_record_id,fee_snapshot)
  values(folio.id,d.reservation_id,(d.fee_terms->>'name')||' × '||(d.fee_terms->>'quantity'),'incidental',d.fee_amount,p_actor,d.id,
    'hotel_operations',d.reservation_id,d.fee_terms||jsonb_build_object('stayTimeDecision',d.id,'taxTreatment','reservation_snapshot')) returning id into cid;
  update invoices set amount=round(amount+d.fee_amount,2) where id=folio.id;
  perform sync_invoice_financials(folio.id);
  update stay_time_decisions set charge_id=cid where id=d.id;
  insert into audit_logs(user_id,action,entity_type,entity_id,after_data)
  values(p_actor,'post_stay_time_fee','folio_charge',cid::text,
    jsonb_build_object('reservationId',d.reservation_id,'decisionId',d.id,'kind',d.kind,'amount',d.fee_amount));
end $$;

-- An earlier approval is replaced, never added to. If its fee is already on the bill, reverse that first.
create function public.stay_time_assert_replaceable(p_reservation_id text, p_kind text)
returns void language plpgsql stable security definer set search_path=public as $$
begin
  if exists(select 1 from stay_time_decisions d join folio_charges c on c.id=d.charge_id
    where d.reservation_id=p_reservation_id and d.kind=p_kind and d.status='approved' and c.status<>'reversed') then
    raise exception 'STAY_TIME_ALREADY_CHARGED';
  end if;
end $$;

create function public.stay_time_apply(p_decision_id uuid, p_actor uuid)
returns void language plpgsql security definer set search_path=public as $$
declare d stay_time_decisions%rowtype;
begin
  select * into d from stay_time_decisions where id=p_decision_id for update;
  perform stay_time_assert_replaceable(d.reservation_id,d.kind);
  update stay_time_decisions set status='superseded' where reservation_id=d.reservation_id and kind=d.kind and status='approved' and id<>d.id;
  update stay_time_decisions set status='approved' where id=d.id;
  if d.kind='early_check_in' then
    update reservations set early_check_in_from=d.requested_for,early_check_in_approved_until=d.standard_at where id=d.reservation_id;
  else
    update stay_time_decisions set room_ready_at=d.requested_for+make_interval(mins=>
      (select turnover_minutes from stay_time_rules where kind='late_checkout')) where id=d.id;
    update reservations set late_checkout_until=d.requested_for where id=d.reservation_id;
    perform stay_time_post_fee(d.id,p_actor);
  end if;
end $$;

-- p_guest_answer: 'none' (no fee to agree to), 'agreed', 'declined' or 'waiver'.
create function public.front_desk_stay_time_request(
  p_reservation_id text, p_kind text, p_time text, p_guest_answer text, p_quoted_fee numeric,
  p_reason text, p_waiver_reason text, p_key uuid, p_actor uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare stay reservations%rowtype; rule stay_time_rules%rowtype; d stay_time_decisions%rowtype; terms jsonb;
  fee numeric; authority text; blocker text; aid uuid; outcome text;
begin
  perform hotel_lock_operating_day();
  perform hotel_actor(p_actor,array['front_desk']);
  if p_key is null then raise exception 'INVALID_STAY_TIME'; end if;
  -- Same order as front_desk_extend_stay: room type, stay, then room.
  select * into stay from reservations where id=p_reservation_id;
  if found then perform stay_time_lock_types(stay); end if;
  select * into stay from reservations where id=p_reservation_id for update;
  if not found then raise exception 'RESERVATION_NOT_FOUND'; end if;

  select * into d from stay_time_decisions where idempotency_key=p_key;
  if found then
    if d.reservation_id<>stay.id or d.kind<>p_kind or d.requested_by<>p_actor or d.reason<>btrim(p_reason)
      or to_char(d.requested_for at time zone (d.fee_terms->>'timezone'),'HH24:MI')<>p_time
      or d.fee_terms->>'guestAnswer'<>p_guest_answer then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
    return jsonb_build_object('id',d.id,'status',d.status,'approvalId',d.approval_id,'feeAmount',d.fee_amount,'feeOutcome',d.fee_outcome,'charged',d.charge_id is not null);
  end if;

  if coalesce(length(btrim(p_reason)),0) not between 3 and 500 then raise exception 'STAY_TIME_REASON_REQUIRED'; end if;
  -- Holds the settings still, so a limit or fee cannot change halfway through.
  select * into rule from stay_time_rules where kind=p_kind for share;
  terms:=stay_time_terms(stay,p_kind,p_time);
  fee:=(terms->>'feeAmount')::numeric;
  if p_quoted_fee is distinct from fee then raise exception 'STAY_TIME_QUOTE_CHANGED'; end if;
  if p_guest_answer is null or p_guest_answer not in('none','agreed','declined','waiver') or (fee>0)<>(p_guest_answer<>'none') then
    raise exception 'STAY_TIME_AGREEMENT_REQUIRED';
  end if;
  if p_guest_answer='waiver' and coalesce(length(btrim(p_waiver_reason)),0) not between 3 and 500 then
    raise exception 'STAY_TIME_WAIVER_REASON_REQUIRED';
  end if;

  authority:=stay_time_authority(rule,(terms->>'minutes')::integer,case when p_guest_answer='waiver' then fee end);
  if p_guest_answer<>'declined' then
    perform stay_time_lock(stay);
    blocker:=stay_time_blocker(stay,p_kind,(terms->>'requestedFor')::timestamptz);
    if blocker is not null then raise exception '%',blocker; end if;
    if exists(select 1 from manager_approval_requests where reservation_id=stay.id and request_type=p_kind and status='pending') then
      raise exception 'APPROVAL_ALREADY_PENDING';
    end if;
    perform stay_time_assert_replaceable(stay.id,p_kind);
    -- An approval nobody applied yet is replaced by this request.
    update manager_approval_requests set execution_status='cancelled',version=version+1,updated_at=now()
      where reservation_id=stay.id and request_type=p_kind and status='approved' and execution_status='awaiting_execution';
  end if;

  outcome:=case p_guest_answer when 'agreed' then 'agreed' when 'declined' then 'declined'
    when 'waiver' then case when authority='front_desk' then 'waived' else 'waiver_requested' end
    else terms->>'feeState' end;
  insert into stay_time_decisions(reservation_id,kind,room_id,room_number,standard_at,requested_for,minutes,status,fee_outcome,
    fee_terms,fee_amount,post_to_bill,guest_answered_at,waiver_reason,waived_by,reason,limits,requested_by,decided_by,decided_role,decided_at,idempotency_key)
  values(stay.id,p_kind,stay.room_id,stay.room_number,(terms->>'standardAt')::timestamptz,(terms->>'requestedFor')::timestamptz,
    (terms->>'minutes')::integer,case when p_guest_answer='declined' then 'declined' else 'escalated' end,outcome,
    (terms->'fee')||jsonb_build_object('timezone',terms->>'timezone','guestAnswer',p_guest_answer),fee,(terms->>'postToBill')::boolean,
    case when fee>0 then now() end,case when p_guest_answer='waiver' then btrim(p_waiver_reason) end,
    case when outcome='waived' then p_actor end,btrim(p_reason),
    jsonb_build_object('frontDeskMinutes',rule.front_desk_minutes,'managerMinutes',rule.manager_minutes,
      'frontDeskWaiver',rule.front_desk_waiver,'managerWaiver',rule.manager_waiver,'limitVersion',rule.limit_version,'ruleVersion',rule.rule_version),
    p_actor,case when authority='front_desk' or p_guest_answer='declined' then p_actor end,
    case when authority='front_desk' or p_guest_answer='declined' then 'front_desk' end,
    case when authority='front_desk' or p_guest_answer='declined' then now() end,p_key) returning * into d;

  if p_guest_answer<>'declined' then
    if authority='front_desk' then
      perform stay_time_apply(d.id,p_actor);
    else
      insert into manager_approval_requests(request_type,related_entity_type,related_entity_id,reservation_id,department,severity,reason,
        requested_action,normal_policy_result,requested_by,authority_level)
      values(p_kind,'reservation',stay.id,stay.id,'front_desk','normal',btrim(p_reason),
        jsonb_build_object(case p_kind when 'early_check_in' then 'requestedTime' else 'requestedUntil' end,
          case p_kind when 'early_check_in' then to_jsonb(p_time) else terms->'requestedFor' end,
          'stayTime',jsonb_build_object('time',p_time,'standardTime',to_char(d.standard_at at time zone (terms->>'timezone'),'HH24:MI'),
            'minutes',d.minutes,'feeState',terms->>'feeState','feeAmount',fee,'feeOutcome',outcome,'postToBill',d.post_to_bill,
            'waiverReason',d.waiver_reason,'roomNumber',stay.room_number,'limits',d.limits)),
        jsonb_build_object('reservationStatus',stay.status,'roomType',stay.room_type,'checkIn',stay.check_in,'checkOut',stay.check_out,
          'policySnapshot',coalesce(stay.operational_policy_snapshot,current_operational_policy_snapshot())),p_actor,authority) returning id into aid;
      update stay_time_decisions set approval_id=aid where id=d.id;
    end if;
  end if;

  select * into d from stay_time_decisions where id=d.id;
  insert into audit_logs(user_id,action,entity_type,entity_id,after_data)
  values(p_actor,'stay_time_'||case d.status when 'approved' then 'approve' when 'escalated' then 'escalate' else 'guest_declined' end,
    'reservation',stay.id,jsonb_build_object('decisionId',d.id,'kind',d.kind,'requestedFor',d.requested_for,'minutes',d.minutes,
      'authority',authority,'feeOutcome',d.fee_outcome,'feeAmount',d.fee_amount,'feeTerms',d.fee_terms,'waiverReason',d.waiver_reason,
      'postToBill',d.post_to_bill,'reason',d.reason,'approvalId',aid,'limits',d.limits));
  return jsonb_build_object('id',d.id,'status',d.status,'approvalId',d.approval_id,'authority',authority,
    'feeAmount',d.fee_amount,'feeOutcome',d.fee_outcome,'charged',d.charge_id is not null);
end $$;

-- ---------------------------------------------------------------------------
-- 5. Review and execution of a request above the Front Desk limit
-- ---------------------------------------------------------------------------
create function public.stay_time_review_guard()
returns trigger language plpgsql security definer set search_path=public as $$
declare d stay_time_decisions%rowtype; stay reservations%rowtype; rule stay_time_rules%rowtype; reviewer text; needed text; blocker text;
begin
  if new.status is not distinct from old.status and new.execution_status is not distinct from old.execution_status then return new; end if;
  select * into d from stay_time_decisions where approval_id=new.id for update;
  if not found then return new; end if; -- Filed before this change.
  if new.status in('rejected','cancelled','expired') or new.execution_status='cancelled' then
    update stay_time_decisions set status=case when new.status='rejected' then 'rejected' else 'superseded' end,
      decided_by=coalesce(new.reviewed_by,decided_by),decided_at=coalesce(new.reviewed_at,decided_at,now()),
      decided_role=coalesce((select role from user_accounts where id=new.reviewed_by),decided_role) where id=d.id;
    return new;
  end if;

  select * into stay from reservations where id=d.reservation_id for update;
  perform stay_time_lock(stay);
  if old.status='pending' and new.status='approved' then
    select role into reviewer from user_accounts where id=new.reviewed_by and active;
    select * into rule from stay_time_rules where kind=d.kind for share;
    needed:=stay_time_authority(rule,d.minutes,case when d.fee_outcome='waiver_requested' then d.fee_amount end);
    if reviewer is distinct from 'owner' and (reviewer is distinct from 'manager' or needed='owner') then
      raise exception 'STAY_TIME_OWNER_REQUIRED';
    end if;
  end if;
  -- The guest may have moved room or dates since asking. The terms they agreed to must still hold.
  if d.standard_at is distinct from (stay_time_terms_standard(stay,d.kind)) then raise exception 'APPROVAL_STALE'; end if;
  blocker:=stay_time_blocker(stay,d.kind,d.requested_for);
  if blocker is not null then raise exception '%',blocker; end if;

  if new.execution_status='executed' then
    perform stay_time_apply(d.id,new.executed_by);
  elsif new.status='approved' then
    update stay_time_decisions set decided_by=new.reviewed_by,decided_role=reviewer,decided_at=now(),
      fee_outcome=case when fee_outcome='waiver_requested' then 'waived' else fee_outcome end,
      waived_by=case when fee_outcome='waiver_requested' then new.reviewed_by else waived_by end where id=d.id;
  end if;
  return new;
end $$;

create function public.stay_time_terms_standard(p_stay reservations, p_kind text)
returns timestamptz language sql stable security definer set search_path=public as $$
  select case p_kind when 'early_check_in' then p_stay.check_in+coalesce((policy->>'checkInTime')::time,'15:00'::time)
    else p_stay.check_out+coalesce((policy->>'checkOutTime')::time,'12:00'::time) end
    at time zone coalesce(policy->>'hotelTimezone','Asia/Manila')
  from (select coalesce(p_stay.operational_policy_snapshot,current_operational_policy_snapshot()) policy) s
$$;

create trigger stay_time_review_guard before update of status, execution_status on public.manager_approval_requests
  for each row when (new.request_type in ('early_check_in','late_checkout')) execute function public.stay_time_review_guard();

-- A guest with a late checkout keeps it when they change rooms, so the new room needs the same check.
create function public.stay_time_room_change_guard()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  perform stay_time_lock(new);
  if stay_time_blocker(new,'late_checkout',new.late_checkout_until)='LATE_CHECKOUT_CONFLICT' then raise exception 'LATE_CHECKOUT_CONFLICT'; end if;
  return new;
end $$;
create trigger stay_time_room_change_guard before update of room_id on public.reservations
  for each row when (old.status='checked_in' and new.status='checked_in' and new.room_id is distinct from old.room_id
    and new.check_out=old.check_out and new.late_checkout_until is not null) execute function public.stay_time_room_change_guard();

-- ---------------------------------------------------------------------------
-- 6. Check-in: every path, staff or QR, respects the approved time
-- ---------------------------------------------------------------------------
create function public.stay_time_early_open(p_stay reservations)
returns boolean language plpgsql stable security definer set search_path=public as $$
declare policy jsonb; local_now timestamp; arrival text:=btrim(coalesce(p_stay.expected_arrival,''));
begin
  policy:=coalesce(p_stay.operational_policy_snapshot,current_operational_policy_snapshot());
  local_now:=now() at time zone coalesce(policy->>'hotelTimezone','Asia/Manila');
  if local_now>=p_stay.check_in+coalesce((policy->>'checkInTime')::time,'15:00'::time) then return true; end if;
  if p_stay.early_check_in_approved_until>now() and coalesce(p_stay.early_check_in_from<=now(),true) then return true; end if;
  if (select approval_always_required from stay_time_rules where kind='early_check_in') then return false; end if;
  return coalesce((policy->>'earlyCheckInAllowed')::boolean,false)
    or (arrival~'^([01][0-9]|2[0-3]):[0-5][0-9]$' and local_now::date=p_stay.check_in and local_now::time>=arrival::time);
end $$;

create function public.stay_time_check_in_guard()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if not stay_time_early_open(old) then raise exception 'EARLY_CHECKIN_NOT_ALLOWED'; end if;
  return new;
end $$;
create trigger stay_time_check_in_guard before update of status on public.reservations
  for each row when (old.status='confirmed' and new.status='checked_in') execute function public.stay_time_check_in_guard();

-- The fee applies only when the guest really checks in before the normal time.
create function public.stay_time_check_in_fee()
returns trigger language plpgsql security definer set search_path=public as $$
declare d stay_time_decisions%rowtype;
begin
  select * into d from stay_time_decisions where reservation_id=new.id and kind='early_check_in' and status='approved';
  if found and now()<d.standard_at then perform stay_time_post_fee(d.id,d.requested_by); end if;
  return null;
end $$;
create trigger stay_time_check_in_fee after update of status on public.reservations
  for each row when (old.status='confirmed' and new.status='checked_in') execute function public.stay_time_check_in_fee();

-- ---------------------------------------------------------------------------
-- 7. Small edits to four existing functions. Each edit must match exactly once or the migration stops.
-- ---------------------------------------------------------------------------
create function pg_temp.edit_function(p_name text, p_old text, p_new text) returns void language plpgsql as $$
declare body text;
begin
  select pg_get_functiondef(p.oid) into strict body from pg_proc p where p.pronamespace='public'::regnamespace and p.proname=p_name;
  if (length(body)-length(replace(body,p_old,'')))<>length(p_old) then raise exception 'EDIT_TARGET_CHANGED %',p_name; end if;
  execute replace(body,p_old,p_new);
end $$;

-- Every booking path asks this function how many rooms of a type are left.
select pg_temp.edit_function('hotel_available_units','), events as (',
  '  union all
    select c.night,c.night+1 from stay_time_room_claims() c
    where c.room_type=p_room_type and c.reservation_id is distinct from p_exclude_reservation
      and c.night>=p_check_in and c.night<p_check_out
  ), events as (');
-- Requests filed the new way are checked by the trigger above, which also knows the cleaning time.
select pg_temp.edit_function('review_manager_approval',
  'if p_decision=''approve''and a.request_type=''early_check_in''then',
  'if p_decision=''approve''and a.request_type=''early_check_in''and not(a.requested_action ? ''stayTime'')then');
select pg_temp.edit_function('review_manager_approval',
  'if p_decision=''approve''and a.request_type=''late_checkout''then',
  'if p_decision=''approve''and a.request_type=''late_checkout''and not(a.requested_action ? ''stayTime'')then');
select pg_temp.edit_function('front_desk_execute_manager_approval',
  'elsif a.request_type=''early_check_in''then',
  'elsif a.requested_action ? ''stayTime'' then null; -- stay_time_review_guard applies it
elsif a.request_type=''early_check_in''then');
-- The guided form is the only way in, so the fee, agreement and limits cannot be skipped.
select pg_temp.edit_function('request_manager_approval',
  'if p_request_type <> ''guest_escalation'' then',
  'if p_request_type in (''early_check_in'',''late_checkout'') then raise exception ''STAY_TIME_FORM_REQUIRED''; end if;
if p_request_type <> ''guest_escalation'' then');
-- The arrival checklist shows the same answer the check-in guard gives.
select pg_temp.edit_function('hotel_reservation_readiness',
  ' if coalesce(p_candidate_room,r.room_id) is null then ci:=array_append(ci,''ROOM_REQUIRED'')',
  ' if r.status=''confirmed'' and not stay_time_early_open(r) and not(''EARLY_APPROVAL_REQUIRED''=any(ci)) then ci:=array_append(ci,''EARLY_APPROVAL_REQUIRED'');end if;
 if coalesce(p_candidate_room,r.room_id) is null then ci:=array_append(ci,''ROOM_REQUIRED'')');

do $$declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace='public'::regnamespace
    and (p.proname like 'stay\_time\_%' or p.proname like '%\_stay\_time\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role',f);
  end loop;
end$$;
grant execute on function public.stay_time_settings(uuid), public.stay_time_room_claims(),
  public.owner_set_stay_time_rule(text,integer,text,text,boolean,integer,boolean,integer,text,uuid),
  public.owner_set_stay_time_limits(text,integer,integer,numeric,numeric,integer,text,uuid),
  public.front_desk_stay_time_quote(text,text,text,uuid),
  public.front_desk_stay_time_request(text,text,text,text,numeric,text,text,uuid,uuid) to service_role;
revoke all on function public.guest_room_is_free(text,date,date,text,uuid) from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
