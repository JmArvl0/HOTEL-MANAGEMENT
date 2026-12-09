-- Same-day availability (local; not applied to any database yet).
--
-- room_is_sellable dropped every room that was not housekeeping-clean when
-- the stay started today, so a room being turned over after a departure
-- disappeared from same-day inventory and same-day bookings were refused.
-- Readiness is enforced where it matters: front_desk_assign_room /
-- front_desk_room_is_eligible and front_desk_check_in still require a clean,
-- available, serviceable room. The predicate keeps the administrative and
-- serviceability blocks.
--
-- maintenance_room_is_blocked(text) has no date parameter, so an open
-- blocking work order still removes the room from every window (unchanged).
-- p_check_in and p_policy are retained for the existing callers' signature.
begin;

create or replace function public.room_is_sellable(p_room_id text,p_check_in date,p_policy jsonb default null)
returns boolean language sql stable set search_path=public as $$
 select exists(select 1 from rooms r where r.id=p_room_id
  and coalesce(r.administratively_active,true) and r.status<>'maintenance'
  and not maintenance_room_is_blocked(r.id))
$$;
revoke all on function public.room_is_sellable(text,date,jsonb) from public,anon,authenticated;
grant execute on function public.room_is_sellable(text,date,jsonb) to service_role;

commit;
