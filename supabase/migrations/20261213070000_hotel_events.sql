-- Task 10: holidays, long weekends and local events shown on the occupancy forecast.
-- A Manager or the Owner keeps the list. A date that is not official yet stays confirmed = false
-- and never changes a forecast.
create table public.hotel_events (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 80),
  event_type text not null check (event_type in ('national_holiday','long_weekend','local_event')),
  start_date date not null,
  end_date date not null,
  confirmed boolean not null default true,
  note text check (char_length(note) <= 200),
  updated_by uuid references public.user_accounts(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date and end_date - start_date <= 30)
);
create unique index hotel_events_one_per_start on public.hotel_events (lower(trim(name)), start_date);
create index hotel_events_dates on public.hotel_events (start_date, end_date);
alter table public.hotel_events enable row level security;
revoke all on table public.hotel_events from public, anon, authenticated, service_role;
grant select on table public.hotel_events to service_role;

create or replace function public.save_hotel_event(
  p_id uuid, p_name text, p_type text, p_start date, p_end date, p_confirmed boolean, p_note text, p_actor_user_id uuid
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_role text; v_before hotel_events%rowtype; v_after hotel_events%rowtype;
begin
  select role into v_role from user_accounts where id=p_actor_user_id and active;
  if v_role is null or v_role not in ('manager','owner') then raise exception 'EVENT_FORBIDDEN'; end if;
  if char_length(trim(coalesce(p_name,''))) not between 2 and 80 or char_length(coalesce(p_note,'')) > 200
    or p_type is null or p_type not in ('national_holiday','long_weekend','local_event')
    or p_start is null or p_end is null or p_end < p_start or p_end - p_start > 30 or p_confirmed is null then
    raise exception 'INVALID_EVENT';
  end if;
  begin
    if p_id is null then
      insert into hotel_events(name,event_type,start_date,end_date,confirmed,note,updated_by)
      values(trim(p_name),p_type,p_start,p_end,p_confirmed,nullif(trim(p_note),''),p_actor_user_id) returning * into v_after;
    else
      select * into v_before from hotel_events where id=p_id for update;
      if not found then raise exception 'EVENT_NOT_FOUND'; end if;
      update hotel_events set name=trim(p_name),event_type=p_type,start_date=p_start,end_date=p_end,confirmed=p_confirmed,
        note=nullif(trim(p_note),''),updated_by=p_actor_user_id,updated_at=now() where id=p_id returning * into v_after;
    end if;
  exception when unique_violation then raise exception 'EVENT_EXISTS';
  end;
  insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)
  values(p_actor_user_id,case when p_id is null then 'create_hotel_event' else 'update_hotel_event' end,'hotel_event',v_after.id::text,
    case when p_id is null then null else to_jsonb(v_before) end,to_jsonb(v_after));
  return v_after.id;
end$$;

create or replace function public.delete_hotel_event(p_id uuid, p_actor_user_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v_role text; v_before hotel_events%rowtype;
begin
  select role into v_role from user_accounts where id=p_actor_user_id and active;
  if v_role is null or v_role not in ('manager','owner') then raise exception 'EVENT_FORBIDDEN'; end if;
  delete from hotel_events where id=p_id returning * into v_before;
  if not found then raise exception 'EVENT_NOT_FOUND'; end if;
  -- The whole entry stays in the activity log, so it can be added again.
  insert into audit_logs(user_id,action,entity_type,entity_id,before_data)
  values(p_actor_user_id,'delete_hotel_event','hotel_event',p_id::text,to_jsonb(v_before));
end$$;

revoke all on function public.save_hotel_event(uuid,text,text,date,date,boolean,text,uuid) from public,anon,authenticated;
revoke all on function public.delete_hotel_event(uuid,uuid) from public,anon,authenticated;
grant execute on function public.save_hotel_event(uuid,text,text,date,date,boolean,text,uuid) to service_role;
grant execute on function public.delete_hotel_event(uuid,uuid) to service_role;

-- Dates checked against the proclamations on lawphil.net: No. 1006 (2026), No. 1427 (2027),
-- No. 1189 (Eid'l Fitr 2026) and No. 1264 (Eid'l Adha 2026). The two Eid dates for 2027 are
-- estimates until their own proclamations come out. 25 February is a working day in both years.
insert into public.hotel_events(name,event_type,start_date,end_date,confirmed,note)
select name,'national_holiday',day,day,confirmed,note from (values
  ('New Year''s Day',date '2026-01-01',true,'Regular holiday · Proclamation No. 1006'),
  ('Chinese New Year','2026-02-17',true,'Special non-working day · Proclamation No. 1006'),
  ('Eid''l Fitr','2026-03-20',true,'Regular holiday · Proclamation No. 1189'),
  ('Maundy Thursday','2026-04-02',true,'Regular holiday · Proclamation No. 1006'),
  ('Good Friday','2026-04-03',true,'Regular holiday · Proclamation No. 1006'),
  ('Black Saturday','2026-04-04',true,'Special non-working day · Proclamation No. 1006'),
  ('Araw ng Kagitingan','2026-04-09',true,'Regular holiday · Proclamation No. 1006'),
  ('Labor Day','2026-05-01',true,'Regular holiday · Proclamation No. 1006'),
  ('Eid''l Adha','2026-05-27',true,'Regular holiday · Proclamation No. 1264'),
  ('Independence Day','2026-06-12',true,'Regular holiday · Proclamation No. 1006'),
  ('Ninoy Aquino Day','2026-08-21',true,'Special non-working day · Proclamation No. 1006'),
  ('National Heroes Day','2026-08-31',true,'Regular holiday · Proclamation No. 1006'),
  ('All Saints'' Day','2026-11-01',true,'Special non-working day · Proclamation No. 1006'),
  ('All Souls'' Day','2026-11-02',true,'Special non-working day · Proclamation No. 1006'),
  ('Bonifacio Day','2026-11-30',true,'Regular holiday · Proclamation No. 1006'),
  ('Immaculate Conception','2026-12-08',true,'Special non-working day · Proclamation No. 1006'),
  ('Christmas Eve','2026-12-24',true,'Special non-working day · Proclamation No. 1006'),
  ('Christmas Day','2026-12-25',true,'Regular holiday · Proclamation No. 1006'),
  ('Rizal Day','2026-12-30',true,'Regular holiday · Proclamation No. 1006'),
  ('Last Day of the Year','2026-12-31',true,'Special non-working day · Proclamation No. 1006'),
  ('New Year''s Day','2027-01-01',true,'Regular holiday · Proclamation No. 1427'),
  ('Chinese New Year','2027-02-06',true,'Special non-working day · Proclamation No. 1427'),
  ('Eid''l Fitr','2027-03-10',false,'Estimated date. Wait for the proclamation.'),
  ('Maundy Thursday','2027-03-25',true,'Regular holiday · Proclamation No. 1427'),
  ('Good Friday','2027-03-26',true,'Regular holiday · Proclamation No. 1427'),
  ('Black Saturday','2027-03-27',true,'Special non-working day · Proclamation No. 1427'),
  ('Araw ng Kagitingan','2027-04-09',true,'Regular holiday · Proclamation No. 1427'),
  ('Labor Day','2027-05-01',true,'Regular holiday · Proclamation No. 1427'),
  ('Eid''l Adha','2027-05-17',false,'Estimated date. Wait for the proclamation.'),
  ('Independence Day','2027-06-12',true,'Regular holiday · Proclamation No. 1427'),
  ('Ninoy Aquino Day','2027-08-21',true,'Special non-working day · Proclamation No. 1427'),
  ('National Heroes Day','2027-08-30',true,'Regular holiday · Proclamation No. 1427'),
  ('All Saints'' Day','2027-11-01',true,'Special non-working day · Proclamation No. 1427'),
  ('All Souls'' Day','2027-11-02',true,'Special non-working day · Proclamation No. 1427'),
  ('Bonifacio Day','2027-11-30',true,'Regular holiday · Proclamation No. 1427'),
  ('Immaculate Conception','2027-12-08',true,'Special non-working day · Proclamation No. 1427'),
  ('Christmas Eve','2027-12-24',true,'Special non-working day · Proclamation No. 1427'),
  ('Christmas Day','2027-12-25',true,'Regular holiday · Proclamation No. 1427'),
  ('Rizal Day','2027-12-30',true,'Regular holiday · Proclamation No. 1427'),
  ('Last Day of the Year','2027-12-31',true,'Special non-working day · Proclamation No. 1427')
) as seed(name,day,confirmed,note);
