begin;

-- Arrival room suggestions after 20261209050000 (local; not applied to any database yet).
--
-- 20261209050000 stopped room_is_sellable from checking housekeeping, so a room
-- being turned over still counts toward same-day sales. Arrival suggestions
-- (20261201040000) relied on that check to keep a dirty room off the list for
-- an arrival today. This keeps that rule here: a same-day arrival is offered
-- only rooms that are clean now; a future arrival still sees rooms that will be
-- cleaned before then ("ready by arrival"). front_desk_check_in still checks
-- physical readiness at check-in.
create or replace function public.front_desk_arrival_room_suggestions(p_reservation_id text)
returns table(room_type_id uuid, room_type_name text, room_id text, room_number text, floor integer, ready_now boolean, reserved_type boolean)
language sql
stable
security definer
set search_path=public
as $$
  select t.id,t.name,x.id,x.number,x.floor,
    (x.status='available' and x.housekeeping='clean') as ready_now,
    (t.name=r.room_type) as reserved_type
  from reservations r
  join room_types t on t.active
  join rooms x on x.type=t.name
  where r.id=p_reservation_id
    and r.status='confirmed'
    and room_is_sellable(x.id,r.check_in,coalesce(r.operational_policy_snapshot,current_operational_policy_snapshot()))
    and (r.check_in>hotel_today(coalesce(r.operational_policy_snapshot,current_operational_policy_snapshot())) or x.housekeeping='clean')
    and not exists(
      select 1 from reservation_room_assignments ra
      where ra.room_id=x.id and ra.status='active' and ra.reservation_id<>r.id
        and ra.check_in<r.check_out and ra.check_out>r.check_in
    )
  order by (t.name=r.room_type) desc,(x.status='available' and x.housekeeping='clean') desc,t.base_rate,t.name,x.number
$$;

revoke all on function public.front_desk_arrival_room_suggestions(text) from public,anon,authenticated;
grant execute on function public.front_desk_arrival_room_suggestions(text) to service_role;

notify pgrst,'reload schema';
commit;
