begin;

-- Arrival room planning for a confirmed stay that has no room yet.
-- Suggestions use full-date sellability for the arrival night (room_is_sellable),
-- the same rule the booking engine uses, so a room that is dirty today but will be
-- cleaned before arrival is offered as "ready by arrival". Physical readiness is
-- still enforced at check-in by front_desk_check_in (ROOM_NOT_READY,
-- ROOM_UNDER_MAINTENANCE, ROOM_ALREADY_ASSIGNED), and the in-house move picker
-- (front_desk_eligible_room_inventory) keeps its ready-now rule unchanged.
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
